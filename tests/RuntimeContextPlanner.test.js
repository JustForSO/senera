import assert from "node:assert/strict";

import {
  RuntimeContextPlanner,
  RuntimeContextProviderRegistry,
  createContextFragment
} from "../src/index.js";
import { parseXmlRoot } from "./helpers/XmlTestUtils.js";

const projectRoot = process.cwd();
const pluginRegistry = {
  runtimeContext: {
    timeZone: "Asia/Shanghai",
    outputServer: {
      origin: "http://127.0.0.1:4310",
      routePath: "/artifacts"
    }
  }
};
const emptyToolRegistry = {
  list() {
    return [];
  },
  listSkillPrompts() {
    return [];
  }
};

function createSceneContext() {
  return {
    session: {
      sessionId: "planner-session",
      sceneIds: ["ControlPanel"],
      activeSceneId: "ControlPanel",
      focusObjectId: "Ref#Power",
      updatedAt: "2026-04-08T10:00:00.000+08:00",
      timeZone: "Asia/Shanghai"
    },
    activeScene: {
      sceneId: "ControlPanel",
      stats: {
        objectCount: 4,
        relationCount: 2,
        eventCount: 1
      },
      focusObject: {
        objectId: "Ref#Power",
        label: "Power",
        geometryKind: "rect",
        bounds: {
          minX: 0,
          minY: 0,
          maxX: 10,
          maxY: 10
        },
        center: {
          x: 5,
          y: 5
        },
        traits: [],
        searchText: "power node",
        score: 1,
        reason: "Session focus"
      },
      salientObjects: [],
      recentEvents: []
    },
    summary: "Shared structured memory session \"planner-session\"."
  };
}

function createMemoryBankContext() {
  return {
    session: {
      sessionId: "planner-session",
      bankIds: ["project"],
      activeBankId: "project",
      recentEntries: [],
      updatedAt: "2026-04-08T10:00:00.000+08:00",
      timeZone: "Asia/Shanghai"
    },
    banks: [
      {
        bankId: "project",
        title: "Project",
        description: "Project architecture memory.",
        kind: "builtin",
        stats: {
          entryCount: 1,
          importantEntryCount: 1,
          tagCount: 2,
          entityCount: 1,
          linkCount: 0
        },
        isActive: true,
        focusAreas: ["architecture"],
        retrievalGuidance: ["Prefer for framework recall."],
        keywords: ["project", "architecture"]
      }
    ],
    activeBank: {
      bankId: "project",
      title: "Project",
      description: "Project architecture memory.",
      kind: "builtin",
      stats: {
        entryCount: 1,
        importantEntryCount: 1,
        tagCount: 2,
        entityCount: 1,
        linkCount: 0
      },
      isActive: true,
      focusAreas: ["architecture"],
      retrievalGuidance: ["Prefer for framework recall."],
      keywords: ["project", "architecture"]
    },
    recentEntries: [],
    summary: "Shared memory-bank session \"planner-session\"."
  };
}

function createMemoryRouting() {
  return {
    request: "记住当前项目框架",
    requestFocus: "write",
    activeBankId: "project",
    primaryBankId: "project",
    primaryBankTitle: "Project",
    candidateBankIds: ["project"],
    scoredBanks: [
      {
        bankId: "project",
        title: "Project",
        score: 240,
        reasons: ["Keyword match: project."],
        intentSummary: "operations write, retrieve; state memory; subjects project, architecture",
        isActive: true
      }
    ],
    summary: "Preferred memory bank: project. Request focus: write. Candidates: project."
  };
}

function createToolExposure() {
  return {
    request: "记住当前项目框架",
    prioritizedToolNames: ["memory.write_entry"],
    scoredTools: [
      {
        name: "memory.write_entry",
        title: "Write Memory Entry",
        score: 80,
        reasons: ["Memory write focus boosts memory.write_entry."],
        source: "builtin",
        contractSummary: "memory/writing; writes memory_bank; visibility prioritized",
        intentSummary: "operations write, persist; state memory; subjects memory entry"
      }
    ],
    candidateToolSkills: [],
    estimatedSkillTokens: 0,
    summary: "Prioritized tools: memory.write_entry. Selected skill hints: 0. Estimated skill-context tokens: 0."
  };
}

async function runCase(name, fn) {
  try {
    await fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    throw error;
  }
}

await runCase("supports custom context providers without changing planner core", async () => {
  const customProvider = {
    fragmentId: "custom_context",
    async buildFragment(input = {}) {
      if (!input.customContext) {
        return null;
      }

      return createContextFragment({
        fragmentId: "custom_context",
        title: "Custom Context",
        summary: input.customContext.summary,
        xml: "<custom_context><summary>Custom routed state.</summary></custom_context>",
        priority: 130,
        channels: ["system", "follow_up"]
      });
    }
  };
  const planner = new RuntimeContextPlanner({
    pluginRegistry,
    toolRegistry: emptyToolRegistry,
    contextProviderRegistry: new RuntimeContextProviderRegistry({
      providers: [
        ...new RuntimeContextProviderRegistry().list(),
        customProvider
      ]
    })
  });

  const plan = await planner.plan({
    sessionId: "planner-session",
    sceneContext: createSceneContext(),
    memoryBankContext: createMemoryBankContext(),
    memoryRouting: createMemoryRouting(),
    toolExposure: createToolExposure(),
    customContext: {
      summary: "Custom routed state."
    }
  });
  const sharedContextXml = await planner.buildSharedContextXml({
    sessionId: "planner-session",
    sceneContext: createSceneContext(),
    memoryBankContext: createMemoryBankContext(),
    memoryRouting: createMemoryRouting(),
    toolExposure: createToolExposure(),
    customContext: {
      summary: "Custom routed state."
    }
  });
  const sharedContext = parseXmlRoot(sharedContextXml, "shared_context", {
    projectRoot
  });

  assert.deepEqual(
    plan.contextFragments.map((fragment) => fragment.fragmentId),
    [
      "scene_context",
      "memory_bank_context",
      "custom_context",
      "memory_routing_context",
      "tool_exposure_context",
      "execution_strategy_context"
    ]
  );
  assert.ok(sharedContext.scene_context);
  assert.ok(sharedContext.memory_bank_context);
  assert.ok(sharedContext.memory_routing_context);
  assert.ok(sharedContext.custom_context);
  assert.ok(sharedContext.tool_exposure_context);
  assert.ok(sharedContext.execution_strategy_context);
  assert.ok(sharedContext.tool_exposure_context?.scored_tools?.item?.intent_summary);
});

await runCase("supports an async execution-strategy resolver without coupling planner core to heuristics", async () => {
  let resolveCalls = 0;
  const planner = new RuntimeContextPlanner({
    pluginRegistry,
    toolRegistry: emptyToolRegistry,
    executionStrategyResolver: {
      async resolve(input = {}) {
        resolveCalls += 1;
        assert.equal(input.request, "先规划再执行");
        return {
          recommendedMode: "plan_then_act",
          complexity: "high",
          riskLevel: "medium",
          reasons: ["The request explicitly asks for staged execution."],
          sourceKind: "model_subagent"
        };
      }
    }
  });

  const plan = await planner.plan({
    userInput: "先规划再执行",
    sessionId: "planner-session",
    sceneContext: createSceneContext(),
    memoryBankContext: createMemoryBankContext(),
    memoryRouting: createMemoryRouting(),
    toolExposure: createToolExposure()
  });

  assert.equal(resolveCalls, 1);
  assert.equal(plan.executionStrategy.recommendedMode, "plan_then_act");
  assert.equal(plan.executionStrategy.sourceKind, "model_subagent");
  assert.match(plan.executionStrategy.summary, /plan_then_act/);
});

await runCase("uses registered providers for direct scene and memory context xml rendering", async () => {
  const planner = new RuntimeContextPlanner({
    pluginRegistry,
    toolRegistry: emptyToolRegistry,
    contextProviderRegistry: new RuntimeContextProviderRegistry({
      providers: [
        {
          fragmentId: "scene_context",
          async buildFragment() {
            return createContextFragment({
              fragmentId: "scene_context",
              xml: "<scene_context><summary>Override scene context.</summary></scene_context>",
              priority: 100,
              channels: ["system", "follow_up"]
            });
          }
        },
        {
          fragmentId: "memory_bank_context",
          async buildFragment() {
            return createContextFragment({
              fragmentId: "memory_bank_context",
              xml: "<memory_bank_context><summary>Override memory context.</summary></memory_bank_context>",
              priority: 120,
              channels: ["system", "follow_up"]
            });
          }
        }
      ]
    })
  });

  const sceneXml = await planner.buildSceneContextXml({
    sceneContext: createSceneContext()
  });
  const memoryXml = await planner.buildMemoryBankContextXml({
    memoryBankContext: createMemoryBankContext()
  });

  assert.equal(sceneXml, "<scene_context><summary>Override scene context.</summary></scene_context>");
  assert.equal(memoryXml, "<memory_bank_context><summary>Override memory context.</summary></memory_bank_context>");
});

await runCase("renders MCP context fragments when MCP server context is present", async () => {
  const planner = new RuntimeContextPlanner({
    pluginRegistry,
    toolRegistry: emptyToolRegistry
  });

  const sharedContextXml = await planner.buildSharedContextXml({
    sessionId: "planner-session",
    sceneContext: createSceneContext(),
    memoryBankContext: createMemoryBankContext(),
    memoryRouting: createMemoryRouting(),
    toolExposure: createToolExposure(),
    mcpContext: {
      enabled: true,
      serverCount: 1,
      summary: "Connected MCP servers: docs (tools 1, resources 1, prompts 1).",
      servers: [
        {
          serverId: "docs",
          title: "Docs",
          transport: "in_memory",
          serverInfo: {
            name: "docs",
            version: "1.0.0"
          },
          capabilities: {
            tools: true,
            resources: true,
            prompts: true,
            sampling: false
          },
          tools: [
            {
              name: "lookup"
            }
          ],
          resources: [
            {
              uri: "docs://architecture"
            }
          ],
          prompts: [
            {
              name: "answer_with_citations"
            }
          ]
        }
      ]
    }
  });
  const sharedContext = parseXmlRoot(sharedContextXml, "shared_context", {
    projectRoot
  });

  assert.ok(sharedContext.mcp_context);
  assert.equal(sharedContext.mcp_context?.server_count, "1");
  assert.equal(sharedContext.mcp_context?.servers?.item?.["@_server_id"], "docs");
  assert.equal(sharedContext.mcp_context?.servers?.item?.tool_names?.item, "lookup");
  assert.equal(sharedContext.mcp_context?.servers?.item?.resource_uris?.item, "docs://architecture");
  assert.equal(sharedContext.mcp_context?.servers?.item?.prompt_names?.item, "answer_with_citations");
});
