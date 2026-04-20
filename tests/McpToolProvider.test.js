import assert from "node:assert/strict";

import {
  McpServerRegistry,
  McpSessionManager,
  McpToolDiscoveryService,
  McpToolProvider,
  McpTransportRegistry,
  RuntimeToolRegistry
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

await runCase("discovers MCP tools through registry/session/discovery and executes them through the runtime registry", async () => {
  const observed = {
    initializeCount: 0,
    initializedCount: 0,
    listCount: 0,
    callCount: 0
  };
  const runtimeConfig = {
    enabled: true,
    servers: [
      {
        serverId: "knowledge",
        title: "Knowledge",
        transport: {
          type: "in_memory"
        },
        exposure: {
          namePrefix: "docs"
        },
        metadata: {
          keywords: ["docs", "knowledge"],
          toolHints: {
            lookup: {
              title: "Lookup Docs",
              description: "Search project documentation through MCP.",
              keywords: ["search", "docs"],
              whenToUse: ["Use when project documentation should be queried through the MCP provider."],
              runtimeContract: {
                domain: "knowledge",
                category: "retrieve"
              }
            }
          }
        }
      }
    ]
  };
  const serverRegistry = new McpServerRegistry({
    runtimeConfig
  });
  const transportRegistry = new McpTransportRegistry();
  const sessionManager = new McpSessionManager({
    projectRoot: process.cwd(),
    serverRegistry,
    transportRegistry,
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
          return {
            serverInfo: {
              name: "knowledge",
              version: "1.0.0"
            }
          };
        case "tools/list":
          observed.listCount += 1;
          return {
            tools: [
              {
                name: "lookup",
                title: "Remote Lookup",
                description: "Search external documentation.",
                inputSchema: {
                  type: "object",
                  properties: {
                    query: {
                      type: "string",
                      minLength: 1
                    }
                  },
                  required: ["query"],
                  additionalProperties: false
                },
                annotations: {
                  readOnlyHint: true,
                  idempotentHint: true
                }
              },
              {
                name: "store_note",
                title: "Store Note",
                description: "Persist one documentation note.",
                inputSchema: {
                  type: "object",
                  properties: {
                    title: {
                      type: "string",
                      minLength: 1
                    }
                  },
                  required: ["title"],
                  additionalProperties: false
                },
                annotations: {
                  destructiveHint: true
                }
              }
            ]
          };
        case "tools/call":
          observed.callCount += 1;
          assert.equal(params.name, "lookup");
          return {
            summary: `Lookup completed for ${params.arguments.query}.`,
            structuredContent: {
              echoedQuery: params.arguments.query,
              source: "mcp",
              sessionId: context.sessionId
            },
            content: [
              {
                type: "text",
                text: `Result for ${params.arguments.query}`
              }
            ],
            isError: false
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
  const provider = new McpToolProvider({
    sessionManager,
    discoveryService
  });
  const registry = new RuntimeToolRegistry({
    builtinTools: [],
    additionalProviders: [provider]
  });

  await registry.refresh({
    sessionId: "alpha"
  });

  const summary = registry.list({
    sessionId: "alpha"
  }).find((item) => item.name === "docs.lookup");
  const writeSummary = registry.list({
    sessionId: "alpha"
  }).find((item) => item.name === "docs.store_note");
  const binding = registry.get("docs.lookup", {
    sessionId: "alpha"
  });
  const result = await registry.execute("docs.lookup", {
    query: "runtime architecture"
  }, {
    sessionId: "alpha"
  });

  assert.equal(summary?.provider?.kind, "mcp");
  assert.equal(summary?.provider?.server, "knowledge");
  assert.equal(summary?.provider?.transport, "in_memory");
  assert.equal(summary?.provider?.remoteToolName, "lookup");
  assert.equal(summary?.contract?.domain, "knowledge");
  assert.equal(summary?.contract?.category, "retrieve");
  assert.equal(summary?.contract?.permissions?.network, "optional");
  assert.equal(summary?.contract?.permissions?.shell, false);
  assert.equal(summary?.contract?.derived?.isReadOnly, true);
  assert.equal(summary?.contract?.riskLevel, "low");
  assert.match(summary?.intent?.summary ?? "", /operations retrieve/);
  assert.equal(writeSummary?.contract?.category, "write");
  assert.equal(writeSummary?.contract?.derived?.touchesPersistentState, true);
  assert.equal(writeSummary?.contract?.derived?.isReadOnly, false);
  assert.equal(writeSummary?.contract?.riskLevel, "high");
  assert.equal(binding.provider.kind, "mcp");
  assert.equal(binding.provider.remoteToolName, "lookup");
  assert.equal(result.outputs.mcpServerId, "knowledge");
  assert.equal(result.outputs.remoteToolName, "lookup");
  assert.equal(result.outputs.structuredContent.echoedQuery, "runtime architecture");
  assert.equal(result.outputs.structuredContent.sessionId, "alpha");
  assert.equal(result.outputs.content[0]?.type, "text");
  assert.equal(observed.initializeCount, 1);
  assert.equal(observed.initializedCount, 1);
  assert.equal(observed.listCount, 1);
  assert.equal(observed.callCount, 1);

  await sessionManager.disposeAll();
});

await runCase("keeps MCP provider snapshots scoped by runtime session", async () => {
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
            namePrefix: "docs"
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
                description: `Session-scoped lookup for ${context.sessionId}.`,
                inputSchema: {
                  type: "object",
                  properties: {},
                  additionalProperties: false
                },
                annotations: {
                  readOnlyHint: true
                }
              }
            ]
          };
        case "tools/call":
          return {
            structuredContent: {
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
  const provider = new McpToolProvider({
    sessionManager,
    discoveryService: new McpToolDiscoveryService({
      serverRegistry,
      sessionManager
    })
  });
  const registry = new RuntimeToolRegistry({
    builtinTools: [],
    additionalProviders: [provider]
  });

  await registry.refresh({
    sessionId: "alpha"
  });
  await registry.refresh({
    sessionId: "beta"
  });

  const alphaBinding = registry.get("docs.lookup", {
    sessionId: "alpha"
  });
  const betaBinding = registry.get("docs.lookup", {
    sessionId: "beta"
  });

  assert.equal(alphaBinding.title, "Lookup alpha");
  assert.equal(betaBinding.title, "Lookup beta");
  assert.notEqual(alphaBinding.description, betaBinding.description);

  await sessionManager.disposeAll();
});

console.log("All MCP tool provider checks passed.");
