import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";

import {
  McpServerRegistry,
  McpSessionManager,
  McpToolDiscoveryService,
  McpTransportRegistry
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

await runCase("refreshes expired discovery cache and reuses the same initialized session", async () => {
  const observed = {
    initializeCount: 0,
    initializedCount: 0,
    listCount: 0,
    callCount: 0
  };
  const serverRegistry = new McpServerRegistry({
    runtimeConfig: {
      enabled: true,
      servers: [
        {
          serverId: "notes",
          transport: {
            type: "in_memory"
          },
          discovery: {
            refreshTtlMs: 5
          }
        }
      ]
    }
  });
  const sessionManager = new McpSessionManager({
    projectRoot: process.cwd(),
    serverRegistry,
    transportRegistry: new McpTransportRegistry(),
    clientInfo: {
      name: "integration-test-client",
      version: "2.0.0"
    },
    initializeConfig: {
      protocolVersion: "2026-02-01",
      capabilities: {
        tools: {
          listChanged: true
        },
        sampling: {}
      }
    },
    inMemoryHandler: async ({ method, params, notification, context }) => {
      if (notification) {
        if (method === "notifications/initialized") {
          observed.initializedCount += 1;
        }
        return null;
      }

      switch (method) {
        case "initialize":
          observed.initializeCount += 1;
          assert.equal(params.protocolVersion, "2026-02-01");
          assert.equal(params.clientInfo.name, "integration-test-client");
          assert.equal(params.clientInfo.version, "2.0.0");
          assert.equal(params.capabilities.tools.listChanged, true);
          assert.deepEqual(params.capabilities.sampling, {});
          return {
            serverInfo: {
              name: "notes",
              version: "1.0.0"
            }
          };
        case "tools/list":
          observed.listCount += 1;
          return {
            tools: [
              {
                name: "lookup",
                title: `Lookup v${observed.listCount}`,
                description: `Discovery round ${observed.listCount}.`,
                inputSchema: {
                  type: "object",
                  properties: {
                    query: {
                      type: "string"
                    }
                  },
                  required: ["query"],
                  additionalProperties: false
                },
                annotations: {
                  readOnlyHint: true
                }
              }
            ]
          };
        case "tools/call":
          observed.callCount += 1;
          return {
            structuredContent: {
              query: params.arguments.query,
              sessionId: context.sessionId
            },
            content: [],
            isError: false
          };
        default:
          throw new Error(`Unexpected MCP method "${method}".`);
      }
    }
  });

  const session = await sessionManager.getSession({
    sessionId: "session-a",
    serverId: "notes"
  });
  const firstTools = await session.listTools();
  await delay(20);
  const secondTools = await session.listTools();
  const result = await sessionManager.callTool({
    sessionId: "session-a",
    serverId: "notes",
    toolName: "lookup",
    input: {
      query: "alpha"
    }
  });

  assert.equal(firstTools[0]?.title, "Lookup v1");
  assert.equal(secondTools[0]?.title, "Lookup v2");
  assert.equal(observed.initializeCount, 1);
  assert.equal(observed.initializedCount, 1);
  assert.equal(observed.listCount, 2);
  assert.equal(observed.callCount, 1);
  assert.equal(result.structuredContent.sessionId, "session-a");

  await sessionManager.disposeAll();
});

await runCase("isolates tool discovery by runtime session and applies discovery filtering", async () => {
  const serverRegistry = new McpServerRegistry({
    runtimeConfig: {
      enabled: true,
      servers: [
        {
          serverId: "workspace",
          transport: {
            type: "in_memory"
          },
          exposure: {
            includeTools: ["lookup"],
            excludeTools: ["mutate"]
          }
        }
      ]
    }
  });
  const sessionManager = new McpSessionManager({
    projectRoot: process.cwd(),
    serverRegistry,
    transportRegistry: new McpTransportRegistry(),
    inMemoryHandler: async ({ method, notification, context }) => {
      if (notification) {
        return null;
      }

      switch (method) {
        case "initialize":
          return {
            serverInfo: {
              name: "workspace",
              version: "1.0.0"
            }
          };
        case "tools/list":
          return {
            tools: [
              {
                name: "lookup",
                title: `Lookup ${context.sessionId}`,
                description: `Lookup tool for ${context.sessionId}.`,
                inputSchema: {
                  type: "object",
                  properties: {},
                  additionalProperties: false
                },
                annotations: {
                  readOnlyHint: true
                }
              },
              {
                name: "mutate",
                title: `Mutate ${context.sessionId}`,
                description: `Mutation tool for ${context.sessionId}.`,
                inputSchema: {
                  type: "object",
                  properties: {},
                  additionalProperties: false
                }
              }
            ]
          };
        default:
          throw new Error(`Unexpected MCP method "${method}".`);
      }
    }
  });
  const discoveryService = new McpToolDiscoveryService({
    serverRegistry,
    sessionManager
  });

  const alphaTools = await discoveryService.discoverTools({
    sessionId: "alpha"
  });
  const betaTools = await discoveryService.discoverTools({
    sessionId: "beta"
  });
  const sessions = await sessionManager.describeSessions();

  assert.deepEqual(alphaTools.map((item) => item.tool.name), ["lookup"]);
  assert.deepEqual(betaTools.map((item) => item.tool.name), ["lookup"]);
  assert.equal(alphaTools[0]?.tool?.title, "Lookup alpha");
  assert.equal(betaTools[0]?.tool?.title, "Lookup beta");
  assert.equal(sessions.length, 2);
  assert.deepEqual(
    sessions.map((item) => item.sessionId),
    ["alpha", "beta"]
  );

  await sessionManager.disposeAll();
});

await runCase("discovers MCP resources and prompts when the server exposes them", async () => {
  const serverRegistry = new McpServerRegistry({
    runtimeConfig: {
      enabled: true,
      servers: [
        {
          serverId: "docs",
          transport: {
            type: "in_memory"
          }
        }
      ]
    }
  });
  const sessionManager = new McpSessionManager({
    projectRoot: process.cwd(),
    serverRegistry,
    transportRegistry: new McpTransportRegistry(),
    inMemoryHandler: async ({ method, notification }) => {
      if (notification) {
        return null;
      }

      switch (method) {
        case "initialize":
          return {
            serverInfo: {
              name: "docs",
              version: "1.0.0"
            },
            capabilities: {
              resources: {},
              prompts: {}
            }
          };
        case "tools/list":
          return {
            tools: []
          };
        case "resources/list":
          return {
            resources: [
              {
                uri: "docs://architecture",
                name: "Architecture"
              }
            ]
          };
        case "prompts/list":
          return {
            prompts: [
              {
                name: "answer_with_citations",
                description: "Answer using citations."
              }
            ]
          };
        default:
          throw new Error(`Unexpected MCP method "${method}".`);
      }
    }
  });

  const resources = await sessionManager.listResources({
    sessionId: "session-a"
  });
  const prompts = await sessionManager.listPrompts({
    sessionId: "session-a"
  });

  assert.equal(resources[0]?.resources[0]?.uri, "docs://architecture");
  assert.equal(prompts[0]?.prompts[0]?.name, "answer_with_citations");

  await sessionManager.disposeAll();
});

await runCase("treats unsupported MCP resources and prompts methods as optional context", async () => {
  const serverRegistry = new McpServerRegistry({
    runtimeConfig: {
      enabled: true,
      servers: [
        {
          serverId: "minimal",
          transport: {
            type: "in_memory"
          }
        }
      ]
    }
  });
  const sessionManager = new McpSessionManager({
    projectRoot: process.cwd(),
    serverRegistry,
    transportRegistry: new McpTransportRegistry(),
    inMemoryHandler: async ({ method, notification }) => {
      if (notification) {
        return null;
      }

      switch (method) {
        case "initialize":
          return {
            serverInfo: {
              name: "minimal",
              version: "1.0.0"
            }
          };
        case "tools/list":
          return {
            tools: []
          };
        case "resources/list":
        case "prompts/list":
          throw new Error("Method not found. code -32601.");
        default:
          throw new Error(`Unexpected MCP method "${method}".`);
      }
    }
  });

  const resources = await sessionManager.listResources({
    sessionId: "session-a"
  });
  const prompts = await sessionManager.listPrompts({
    sessionId: "session-a"
  });

  assert.deepEqual(resources[0]?.resources, []);
  assert.deepEqual(prompts[0]?.prompts, []);

  await sessionManager.disposeAll();
});

console.log("All MCP session manager checks passed.");
