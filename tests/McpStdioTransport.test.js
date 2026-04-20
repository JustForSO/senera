import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough, Writable } from "node:stream";

import {
  JsonRpcMessageBuffer,
  StdioMcpTransport,
  encodeJsonRpcMessage
} from "../src/index.js";

async function runCase(name, fn) {
  try {
    await fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    throw error;
  }
}

await runCase("speaks framed JSON-RPC over stdio and respawns cleanly after close", async () => {
  const harness = createFakeSpawnHarness();
  const transport = new StdioMcpTransport({
    definition: {
      serverId: "stdio_fake",
      transport: {
        type: "stdio",
        command: "node",
        args: ["fake-mcp.js"]
      },
      lifecycle: {
        initializeTimeoutMs: 500,
        requestTimeoutMs: 500
      }
    },
    context: {
      projectRoot: process.cwd()
    },
    spawnImpl: harness.spawnImpl
  });

  const firstInitialize = await transport.request("initialize", {
    clientInfo: {
      name: "test-client",
      version: "1.0.0"
    }
  }, 500);
  await transport.notify("notifications/initialized", {});
  const firstList = await transport.request("tools/list", {}, 500);

  assert.equal(firstInitialize.serverInfo.name, "fake-1");
  assert.equal(firstList.tools[0]?.name, "lookup_1");
  assert.equal(harness.servers[0]?.notifications[0]?.method, "notifications/initialized");

  await transport.close();

  const secondInitialize = await transport.request("initialize", {
    clientInfo: {
      name: "test-client",
      version: "1.0.0"
    }
  }, 500);
  const secondList = await transport.request("tools/list", {}, 500);

  assert.equal(secondInitialize.serverInfo.name, "fake-2");
  assert.equal(secondList.tools[0]?.name, "lookup_2");
  assert.equal(harness.servers.length, 2);

  await transport.close();
});

await runCase("surfaces JSON-RPC errors from the stdio server", async () => {
  const harness = createFakeSpawnHarness({
    failMethod: "tools/call"
  });
  const transport = new StdioMcpTransport({
    definition: {
      serverId: "stdio_error",
      transport: {
        type: "stdio",
        command: "node",
        args: ["fake-mcp.js"]
      },
      lifecycle: {
        initializeTimeoutMs: 500,
        requestTimeoutMs: 500
      }
    },
    context: {
      projectRoot: process.cwd()
    },
    spawnImpl: harness.spawnImpl
  });

  await assert.rejects(
    () => transport.request("tools/call", {
      name: "lookup",
      arguments: {}
    }, 500),
    /Forced tools\/call failure/
  );

  await transport.close();
});

console.log("All MCP stdio transport checks passed.");

function createFakeSpawnHarness(options = {}) {
  const servers = [];

  return {
    servers,
    spawnImpl(command, args, spawnOptions) {
      const server = createFakeChildServer({
        command,
        args,
        spawnOptions,
        spawnIndex: servers.length + 1,
        failMethod: options.failMethod
      });
      servers.push(server);
      return server.child;
    }
  };
}

function createFakeChildServer(options = {}) {
  const child = new EventEmitter();
  const notifications = [];
  const messageBuffer = new JsonRpcMessageBuffer();

  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.stdin = new Writable({
    write(chunk, _encoding, callback) {
      const messages = messageBuffer.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));

      Promise.all(messages.map((message) => handleMessage(message)))
        .then((responses) => {
          for (const response of responses.filter(Boolean)) {
            child.stdout.write(encodeJsonRpcMessage(response));
          }
          callback();
        })
        .catch((error) => callback(error));
    }
  });
  child.kill = () => {
    queueMicrotask(() => child.emit("close", 0));
    child.stdout.end();
    child.stderr.end();
    child.stdin.end();
    return true;
  };

  queueMicrotask(() => child.emit("spawn"));

  return {
    child,
    notifications
  };

  async function handleMessage(message) {
    if (!Object.prototype.hasOwnProperty.call(message, "id")) {
      notifications.push(message);
      return null;
    }

    if (message.method === options.failMethod) {
      return {
        jsonrpc: "2.0",
        id: message.id,
        error: {
          code: -32000,
          message: `Forced ${message.method} failure`
        }
      };
    }

    switch (message.method) {
      case "initialize":
        return {
          jsonrpc: "2.0",
          id: message.id,
          result: {
            serverInfo: {
              name: `fake-${options.spawnIndex}`,
              version: "1.0.0"
            }
          }
        };
      case "tools/list":
        return {
          jsonrpc: "2.0",
          id: message.id,
          result: {
            tools: [
              {
                name: `lookup_${options.spawnIndex}`,
                title: `Lookup ${options.spawnIndex}`,
                description: "Fake MCP lookup tool.",
                inputSchema: {
                  type: "object",
                  properties: {
                    query: {
                      type: "string"
                    }
                  },
                  required: ["query"],
                  additionalProperties: false
                }
              }
            ]
          }
        };
      case "tools/call":
        return {
          jsonrpc: "2.0",
          id: message.id,
          result: {
            structuredContent: {
              ok: true,
              spawnIndex: options.spawnIndex
            },
            content: [],
            isError: false
          }
        };
      default:
        return {
          jsonrpc: "2.0",
          id: message.id,
          error: {
            code: -32601,
            message: `Unknown method ${message.method}`
          }
        };
    }
  }
}
