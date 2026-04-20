import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import { resolve } from "node:path";

import {
  MemoryBankService,
  RuntimeToolCatalog,
  SceneMemoryService,
  createMemoryRuntimeTools,
  createSceneRuntimeTools,
  loadRuntimeConfig,
  loadPluginRegistry
} from "../src/index.js";
import { asArray, parseXmlRoot } from "./helpers/XmlTestUtils.js";
import { ControlPanelSceneDocument } from "./spatialMemory/fixtures/ControlPanelScene.js";

async function runCase(name, fn) {
  try {
    await fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    throw error;
  }
}

const projectRoot = process.cwd();
const memoryDir = ".memory/testRuntimeToolCatalog";
const absoluteMemoryDir = resolve(projectRoot, memoryDir);
await rm(absoluteMemoryDir, { recursive: true, force: true });

try {
  await runCase("lists built-in scene and memory tools and groups them separately from plugins", async () => {
    const pluginRegistry = await loadPluginRegistry({
      projectRoot
    });
    const sceneMemoryService = SceneMemoryService.create({
      projectRoot,
      memoryDir,
      defaultSessionId: "catalog-session",
      snapshotOnWrite: false
    });
    const memoryBankService = MemoryBankService.create({
      projectRoot,
      memoryDir,
      defaultSessionId: "catalog-session",
      snapshotOnWrite: false,
      searchConfig: {
        engine: "v1",
        v1: {
          candidates: {
            maxCandidates: 60,
            maxRerankCandidates: 24
          },
          embeddings: {
            enabled: true,
            model: "fake-embed-1",
            batchSize: 16,
            cache: { enabled: false }
          },
          rerank: {
            enabled: false,
            model: "fake-rerank-1",
            maxDocuments: 24
          }
        }
      },
      embeddingsClient: createFakeEmbeddingsClient()
    });
    const toolCatalog = new RuntimeToolCatalog({
      pluginRegistry,
      sceneMemoryService,
      memoryBankService,
      builtinTools: [
        ...createSceneRuntimeTools(sceneMemoryService),
        ...createMemoryRuntimeTools(memoryBankService)
      ]
    });

    const toolNames = toolCatalog.list().map((tool) => tool.name);
    const promptContext = await toolCatalog.buildSystemPromptContext({
      sessionId: "catalog-session",
      candidateToolNames: ["scene.select_objects", "memory.search_entries", "drawing.generate"]
    });

    assert.ok(toolNames.includes("scene.select_objects"));
    assert.ok(toolNames.includes("scene.create_from_document"));
    assert.ok(toolNames.includes("memory.write_entry"));
    assert.ok(toolNames.includes("memory.search_entries"));
    assert.ok(toolNames.includes("drawing.generate"));
    assert.ok(toolNames.includes("runtime.search_tools"));
    const sceneSelect = toolCatalog.list().find((tool) => tool.name === "scene.select_objects");
    const memoryWrite = toolCatalog.list().find((tool) => tool.name === "memory.write_entry");
    const drawingGenerate = toolCatalog.list().find((tool) => tool.name === "drawing.generate");
    const searchTools = toolCatalog.list().find((tool) => tool.name === "runtime.search_tools");
    assert.equal(sceneSelect?.contract?.domain, "scene");
    assert.equal(sceneSelect?.contract?.derived?.hasSessionStateWrites, true);
    assert.match(sceneSelect?.intent?.summary ?? "", /operations .*retrieve/);
    assert.equal(sceneSelect?.provider?.kind, "builtin");
    assert.equal(sceneSelect?.provider?.transport, "inproc");
    assert.equal(memoryWrite?.contract?.derived?.touchesPersistentState, true);
    assert.match(memoryWrite?.intent?.summary ?? "", /operations .*write/);
    assert.equal(memoryWrite?.provider?.kind, "builtin");
    assert.equal(drawingGenerate?.contract?.domain, "plugin");
    assert.equal(drawingGenerate?.contract?.outputs?.artifacts?.enabled, true);
    assert.equal(drawingGenerate?.provider?.kind, "process_plugin");
    assert.equal(drawingGenerate?.provider?.runtime, "node");
    assert.equal(searchTools?.contract?.domain, "runtime");
    assert.equal(searchTools?.contract?.concurrency, "parallel_safe");
    assert.ok(Array.isArray(promptContext.toolGroups[0]?.tools[0]?.intent?.lines));
    assert.ok(promptContext.toolGroups[0]?.tools[0]?.provider?.summary);
    assert.equal(promptContext.toolGroups[0]?.id, "runtime_orchestration");
    assert.deepEqual(promptContext.tools.map((tool) => tool.name), ["runtime.search_tools"]);
    assert.deepEqual(promptContext.candidateToolSkills.map((skill) => skill.name), ["runtime.search_tools"]);
    assert.ok(promptContext.toolCatalog.hiddenToolCount > 0);
    assert.ok(promptContext.toolCatalog.hiddenGroups.some((group) => group.id === "memory_catalog"));
    assert.equal(promptContext.toolCatalog.disclosureEnabled, true);
    assert.equal(promptContext.toolCatalog.searchToolName, "runtime.search_tools");
    assert.match(promptContext.memorySummary, /Shared memory-bank session "catalog-session"/);
  });

  await runCase("defers memory routing to the model/tools instead of host-side heuristics", async () => {
    const pluginRegistry = await loadPluginRegistry({
      projectRoot
    });
    const sceneMemoryService = SceneMemoryService.create({
      projectRoot,
      memoryDir,
      defaultSessionId: "catalog-session",
      snapshotOnWrite: false
    });
    const memoryBankService = MemoryBankService.create({
      projectRoot,
      memoryDir,
      defaultSessionId: "catalog-session",
      snapshotOnWrite: false,
      searchConfig: {
        engine: "v1",
        v1: {
          candidates: {
            maxCandidates: 60,
            maxRerankCandidates: 24
          },
          embeddings: {
            enabled: true,
            model: "fake-embed-1",
            batchSize: 16,
            cache: { enabled: false }
          },
          rerank: {
            enabled: false,
            model: "fake-rerank-1",
            maxDocuments: 24
          }
        }
      },
      embeddingsClient: createFakeEmbeddingsClient()
    });
    const toolCatalog = new RuntimeToolCatalog({
      pluginRegistry,
      sceneMemoryService,
      memoryBankService,
      builtinTools: [
        ...createSceneRuntimeTools(sceneMemoryService),
        ...createMemoryRuntimeTools(memoryBankService)
      ]
    });

    const promptContext = await toolCatalog.buildSystemPromptContext({
      sessionId: "catalog-session",
      userInput: "请记住当前项目框架的结构化协议和重构路线。"
    });
    const sharedContextXml = await toolCatalog.buildSharedContextXml({
      sessionId: "catalog-session",
      userInput: "请记住当前项目框架的结构化协议和重构路线。"
    });

    assert.equal(promptContext.memoryRouting.primaryBankId, null);
    assert.equal(promptContext.memoryRouting.requestFocus, "general");
    assert.deepEqual(promptContext.tools.map((tool) => tool.name), ["runtime.search_tools"]);
    assert.match(promptContext.toolCatalog.summary, /runtime\.search_tools/);
    assert.match(sharedContextXml, /<memory_bank_context>/);
    assert.doesNotMatch(sharedContextXml, /<memory_routing_context>/);
  });

  await runCase("allows configurable rendering limits for memory-routing and tool-exposure context xml", async () => {
    const pluginRegistry = await loadPluginRegistry({
      projectRoot
    });
    const sceneMemoryService = SceneMemoryService.create({
      projectRoot,
      memoryDir,
      defaultSessionId: "catalog-session",
      snapshotOnWrite: false
    });
    const memoryBankService = MemoryBankService.create({
      projectRoot,
      memoryDir,
      defaultSessionId: "catalog-session",
      snapshotOnWrite: false,
      searchConfig: {
        engine: "v1",
        v1: {
          candidates: {
            maxCandidates: 60,
            maxRerankCandidates: 24
          },
          embeddings: {
            enabled: true,
            model: "fake-embed-1",
            batchSize: 16,
            cache: { enabled: false }
          },
          rerank: {
            enabled: false,
            model: "fake-rerank-1",
            maxDocuments: 24
          }
        }
      },
      embeddingsClient: createFakeEmbeddingsClient()
    });
    const toolCatalog = new RuntimeToolCatalog({
      pluginRegistry,
      sceneMemoryService,
      memoryBankService,
      builtinTools: [
        ...createSceneRuntimeTools(sceneMemoryService),
        ...createMemoryRuntimeTools(memoryBankService)
      ]
    });

    const sharedContextXml = await toolCatalog.buildSharedContextXml({
      sessionId: "catalog-session",
      userInput: "请记住当前项目框架的结构化协议和重构路线。",
      memoryRouting: {
        request: "请记住当前项目框架的结构化协议和重构路线。",
        requestFocus: "write",
        activeBankId: "project",
        primaryBankId: "project",
        primaryBankTitle: "Project Framework",
        candidateBankIds: ["project", "daily_log"],
        scoredBanks: [
          {
            bankId: "project",
            title: "Project Framework",
            score: 100,
            reasons: ["External routing injected by host."],
            intentSummary: "operations write; state memory; subjects project framework",
            isActive: true
          },
          {
            bankId: "daily_log",
            title: "Daily Log",
            score: 80,
            reasons: ["Secondary candidate."],
            intentSummary: "operations write; state memory; subjects daily log",
            isActive: false
          }
        ],
        summary: "Preferred memory bank: project."
      },
      maxRenderedBankCount: 1,
      maxRenderedToolCount: 2
    });
    const sharedContext = parseXmlRoot(sharedContextXml, "shared_context", {
      projectRoot
    });

    assert.equal(asArray(sharedContext.memory_routing_context?.scored_banks?.item).length, 1);
    assert.equal(sharedContext.tool_exposure_context ?? null, null);
  });

  await runCase("auto-selects structured spatial retrieval tools for spatial lookup requests", async () => {
    const pluginRegistry = await loadPluginRegistry({
      projectRoot
    });
    const sceneMemoryService = SceneMemoryService.create({
      projectRoot,
      memoryDir,
      defaultSessionId: "catalog-session",
      snapshotOnWrite: false
    });
    const memoryBankService = MemoryBankService.create({
      projectRoot,
      memoryDir,
      defaultSessionId: "catalog-session",
      snapshotOnWrite: false,
      searchConfig: {
        engine: "v1",
        v1: {
          candidates: {
            maxCandidates: 60,
            maxRerankCandidates: 24
          },
          embeddings: {
            enabled: true,
            model: "fake-embed-1",
            batchSize: 16,
            cache: { enabled: false }
          },
          rerank: {
            enabled: false,
            model: "fake-rerank-1",
            maxDocuments: 24
          }
        }
      },
      embeddingsClient: createFakeEmbeddingsClient()
    });
    const toolSearchEmbeddingsClient = createFakeEmbeddingsClient();
    const baseConfig = loadRuntimeConfig(projectRoot);
    const toolCatalog = new RuntimeToolCatalog({
      pluginRegistry,
      sceneMemoryService,
      memoryBankService,
      xmlRuntimeConfig: {
        ...baseConfig.xmlRuntime,
        toolSearch: {
          ...baseConfig.xmlRuntime.toolSearch,
          v1: {
            ...baseConfig.xmlRuntime.toolSearch?.v1,
            embeddings: {
              ...baseConfig.xmlRuntime.toolSearch?.v1?.embeddings,
              enabled: true,
              model: "fake-embed-1",
              batchSize: 16,
              cache: { enabled: true }
            },
            rerank: {
              ...baseConfig.xmlRuntime.toolSearch?.v1?.rerank,
              enabled: false
            }
          }
        }
      },
      toolSearchEmbeddingsClient,
      toolSearchEmbeddingsRepository: createInMemoryEmbeddingsRepository(),
      builtinTools: [
        ...createSceneRuntimeTools(sceneMemoryService),
        ...createMemoryRuntimeTools(memoryBankService)
      ]
    });

    await toolCatalog.execute("scene.create_from_document", {
      document: ControlPanelSceneDocument
    }, {
      sessionId: "catalog-session"
    });

    const promptContext = await toolCatalog.buildSystemPromptContext({
      sessionId: "catalog-session",
      userInput: "What is 40 units right of Ref#Power?"
    });

    assert.deepEqual(promptContext.tools.map((tool) => tool.name), ["runtime.search_tools"]);
    const searchResult = await toolCatalog.execute("runtime.search_tools", {
      query: "scene.select_objects"
    }, {
      sessionId: "catalog-session",
      visibleToolNames: promptContext.toolCatalog.visibleToolNames
    });
    assert.ok(searchResult.outputs.matches.some((tool) => tool.name === "scene.select_objects"));
  });

  await runCase("executes built-in scene and memory tools through the unified catalog and updates shared memory", async () => {
    const pluginRegistry = await loadPluginRegistry({
      projectRoot
    });
    const sceneMemoryService = SceneMemoryService.create({
      projectRoot,
      memoryDir,
      defaultSessionId: "catalog-session",
      snapshotOnWrite: false
    });
    const memoryBankService = MemoryBankService.create({
      projectRoot,
      memoryDir,
      defaultSessionId: "catalog-session",
      snapshotOnWrite: false,
      searchConfig: {
        engine: "v1",
        v1: {
          candidates: {
            maxCandidates: 60,
            maxRerankCandidates: 24
          },
          embeddings: {
            enabled: true,
            model: "fake-embed-1",
            batchSize: 16,
            cache: { enabled: false }
          },
          rerank: {
            enabled: false,
            model: "fake-rerank-1",
            maxDocuments: 24
          }
        }
      },
      embeddingsClient: createFakeEmbeddingsClient()
    });
    const toolCatalog = new RuntimeToolCatalog({
      pluginRegistry,
      sceneMemoryService,
      memoryBankService,
      builtinTools: [
        ...createSceneRuntimeTools(sceneMemoryService),
        ...createMemoryRuntimeTools(memoryBankService)
      ]
    });

    const createResult = await toolCatalog.execute("scene.create_from_document", {
      document: ControlPanelSceneDocument
    }, {
      sessionId: "catalog-session"
    });
    const selectResult = await toolCatalog.execute("scene.select_objects", {
      mode: "offset",
      anchorRef: "Ref#Power",
      direction: "Right",
      distance: 40
    }, {
      sessionId: "catalog-session"
    });
    const writeMemoryResult = await toolCatalog.execute("memory.write_entry", {
      bankId: "project",
      title: "Scene runtime integration",
      summary: "Use scene.* and memory.* as structured built-in runtime tools.",
      tags: ["scene", "memory", "runtime"],
      entities: ["RuntimeToolCatalog", "XmlSkillRuntime"],
      importance: 5
    }, {
      sessionId: "catalog-session"
    });
    const searchMemoryResult = await toolCatalog.execute("memory.search_entries", {
      mode: "hybrid",
      bankId: "project",
      query: "structured runtime tools"
    }, {
      sessionId: "catalog-session"
    });
    const sharedContextXml = await toolCatalog.buildSharedContextXml({
      sessionId: "catalog-session"
    });
    const sharedContext = parseXmlRoot(sharedContextXml, "shared_context", {
      projectRoot
    });

    assert.equal(createResult.outputs.sceneId, "ControlPanel");
    assert.equal(selectResult.outputs.hits[0]?.objectId, "Ref#Fuse");
    assert.equal(writeMemoryResult.outputs.bank.bankId, "project");
    assert.equal(searchMemoryResult.outputs.hits[0]?.bankId, "project");
    assert.equal(sharedContext.scene_context?.session?.active_scene_id, "ControlPanel");
    assert.equal(sharedContext.scene_context?.session?.focus_object_id, "Ref#Fuse");
    assert.equal(sharedContext.memory_bank_context?.session?.active_bank_id, "project");
    assert.equal(sharedContext.memory_routing_context ?? null, null);
    assert.equal(sharedContext.tool_exposure_context ?? null, null);
  });

  await runCase("searches hidden tools through the host-side runtime.search_tools binding", async () => {
    const pluginRegistry = await loadPluginRegistry({
      projectRoot
    });
    const sceneMemoryService = SceneMemoryService.create({
      projectRoot,
      memoryDir,
      defaultSessionId: "catalog-session",
      snapshotOnWrite: false
    });
    const memoryBankService = MemoryBankService.create({
      projectRoot,
      memoryDir,
      defaultSessionId: "catalog-session",
      snapshotOnWrite: false,
      searchConfig: {
        engine: "v1",
        v1: {
          candidates: {
            maxCandidates: 60,
            maxRerankCandidates: 24
          },
          embeddings: {
            enabled: true,
            model: "fake-embed-1",
            batchSize: 16,
            cache: { enabled: false }
          },
          rerank: {
            enabled: false,
            model: "fake-rerank-1",
            maxDocuments: 24
          }
        }
      },
      embeddingsClient: createFakeEmbeddingsClient()
    });
    const toolSearchEmbeddingsClient = createFakeEmbeddingsClient();
    const baseConfig = loadRuntimeConfig(projectRoot);
    const toolCatalog = new RuntimeToolCatalog({
      pluginRegistry,
      sceneMemoryService,
      memoryBankService,
      xmlRuntimeConfig: {
        ...baseConfig.xmlRuntime,
        toolSearch: {
          ...baseConfig.xmlRuntime.toolSearch,
          v1: {
            ...baseConfig.xmlRuntime.toolSearch?.v1,
            embeddings: {
              ...baseConfig.xmlRuntime.toolSearch?.v1?.embeddings,
              enabled: true,
              model: "fake-embed-1",
              batchSize: 16,
              cache: { enabled: true }
            },
            rerank: {
              ...baseConfig.xmlRuntime.toolSearch?.v1?.rerank,
              enabled: false
            }
          }
        }
      },
      toolSearchEmbeddingsClient,
      toolSearchEmbeddingsRepository: createInMemoryEmbeddingsRepository(),
      builtinTools: [
        ...createSceneRuntimeTools(sceneMemoryService),
        ...createMemoryRuntimeTools(memoryBankService)
      ]
    });

    const promptContext = await toolCatalog.buildSystemPromptContext({
      sessionId: "catalog-session",
      userInput: "我要找能搜索项目记忆的工具"
    });
    const result = await toolCatalog.execute("runtime.search_tools", {
      query: "search project memory"
    }, {
      sessionId: "catalog-session",
      visibleToolNames: promptContext.toolCatalog.visibleToolNames
    });

    const memorySearchTool = result.outputs.matches.find((tool) => tool.name === "memory.search_entries");
    assert.ok(memorySearchTool);
    assert.match(memorySearchTool.inputTypeSignature, /type Input =/);
    assert.match(memorySearchTool.inputTypeSummary, /query/);
    assert.ok(result.outputs.hiddenToolCount >= 0);
  });

  await runCase("supports search_only disclosure without injecting hidden tool skills into the system prompt", async () => {
    const pluginRegistry = await loadPluginRegistry({
      projectRoot
    });
    const sceneMemoryService = SceneMemoryService.create({
      projectRoot,
      memoryDir,
      defaultSessionId: "catalog-session",
      snapshotOnWrite: false
    });
    const memoryBankService = MemoryBankService.create({
      projectRoot,
      memoryDir,
      defaultSessionId: "catalog-session",
      snapshotOnWrite: false,
      searchConfig: {
        engine: "v1",
        v1: {
          candidates: {
            maxCandidates: 60,
            maxRerankCandidates: 24
          },
          embeddings: {
            enabled: true,
            model: "fake-embed-1",
            batchSize: 16,
            cache: { enabled: false }
          },
          rerank: {
            enabled: false,
            model: "fake-rerank-1",
            maxDocuments: 24
          }
        }
      },
      embeddingsClient: createFakeEmbeddingsClient()
    });

    const baseConfig = loadRuntimeConfig(projectRoot);
    const toolCatalog = new RuntimeToolCatalog({
      pluginRegistry,
      sceneMemoryService,
      memoryBankService,
      xmlRuntimeConfig: {
        ...baseConfig.xmlRuntime,
        progressiveDisclosure: {
          ...baseConfig.xmlRuntime.progressiveDisclosure,
          enabled: true,
          mode: "search_only",
          maxVisibleTools: 1,
          alwaysVisibleTools: ["runtime.search_tools"],
          searchTool: {
            ...baseConfig.xmlRuntime.progressiveDisclosure.searchTool,
            enabled: true,
            name: "runtime.search_tools"
          }
        }
      },
      builtinTools: [
        ...createSceneRuntimeTools(sceneMemoryService),
        ...createMemoryRuntimeTools(memoryBankService)
      ]
    });

    const promptContext = await toolCatalog.buildSystemPromptContext({
      sessionId: "catalog-session",
      userInput: "我要找能写入记忆的工具"
    });

    assert.deepEqual(promptContext.tools.map((tool) => tool.name), ["runtime.search_tools"]);
    assert.ok(promptContext.candidateToolSkills.every((skill) => skill.name === "runtime.search_tools"));
  });

  console.log("All runtime tool catalog checks passed.");
} finally {
  await rm(absoluteMemoryDir, { recursive: true, force: true });
}

function createFakeEmbeddingsClient() {
  function embedOne(text) {
    const value = String(text ?? "").toLowerCase();
    const memory = (value.includes("memory") ? 1 : 0) + (value.includes("project") ? 0.25 : 0);
    const scene = (value.includes("scene") ? 1 : 0) + (value.includes("spatial") ? 0.5 : 0);
    return [memory, scene];
  }

  return {
    async embedText(text) {
      return embedOne(text);
    },
    async embedTexts(texts) {
      return (Array.isArray(texts) ? texts : []).map((text) => embedOne(text));
    }
  };
}

function createInMemoryEmbeddingsRepository() {
  let stored = null;
  return {
    async readEmbeddings() {
      return stored;
    },
    async writeEmbeddings(payload) {
      stored = payload;
      return stored;
    }
  };
}
