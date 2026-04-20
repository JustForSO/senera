import assert from "node:assert/strict";

import {
  RuntimeToolCatalog,
  createRuntimeIntentProfile,
  createRuntimeToolContract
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

await runCase("prioritizes unfamiliar tools through runtime intent metadata instead of tool-name aliases", async () => {
  const toolSearchEmbeddingsClient = createFakeEmbeddingsClient();
  const toolCatalog = new RuntimeToolCatalog({
    pluginRegistry: {
      runtimeContext: {
        timeZone: "UTC",
        outputServer: {
          origin: "http://127.0.0.1:4310",
          routePath: "/artifacts"
        }
      }
    },
    xmlRuntimeConfig: {
      toolSearch: {
        engine: "v1",
        v1: {
          candidates: {
            maxCandidates: 10,
            maxRerankCandidates: 10
          },
          embeddings: {
            enabled: true,
            model: "fake-embed-1",
            batchSize: 16,
            cache: { enabled: true }
          },
          rerank: {
            enabled: false,
            model: "fake-rerank-1",
            maxDocuments: 10
          }
        }
      }
    },
    toolSearchEmbeddingsClient,
    toolSearchEmbeddingsRepository: createInMemoryEmbeddingsRepository(),
    toolRegistry: {
      list() {
        return tools;
      }
    }
  });
  const tools = [
    {
      name: "structured.persist_note",
      title: "Persist Structured Note",
      description: "Persist durable framework notes into shared memory.",
      keywords: ["framework", "protocol", "memory"],
      source: "builtin",
      contract: createRuntimeToolContract({
        domain: "memory",
        category: "writing",
        effects: {
          reads: ["memory_bank"],
          writes: ["memory_bank"]
        }
      }),
      intent: createRuntimeIntentProfile({
        verbs: ["persist", "save", "remember", "store", "记录", "持久化"],
        subjects: ["framework decision", "shared memory", "architecture protocol", "架构协议"],
        scenarios: ["persist durable framework decisions into shared memory"],
        operations: ["write", "persist"],
        stateScopes: ["memory"]
      }),
      whenToUse: ["Use when durable framework decisions should be written into shared memory."]
    },
    {
      name: "orbital.vector_scan",
      title: "Vector Scan",
      description: "Inspect scene vectors around a spatial anchor.",
      keywords: ["scene", "vector", "spatial"],
      source: "builtin",
      contract: createRuntimeToolContract({
        domain: "scene",
        category: "retrieval",
        effects: {
          reads: ["scene_memory"],
          writes: []
        }
      }),
      intent: createRuntimeIntentProfile({
        verbs: ["scan", "inspect", "locate"],
        subjects: ["scene vectors", "spatial anchor"],
        scenarios: ["inspect spatial vectors around a scene anchor"],
        operations: ["retrieve", "inspect"],
        stateScopes: ["scene"]
      }),
      whenToUse: ["Use when the request is about spatial vectors around an anchor."]
    }
  ];

  const result = await toolCatalog.searchTools("persist framework memory", {
    maxResults: 2
  });

  assert.equal(result.matches[0]?.name, "structured.persist_note");
});

function createFakeEmbeddingsClient() {
  function embedOne(text) {
    const value = String(text ?? "").toLowerCase();
    const memory = (value.includes("memory") ? 1 : 0) + (value.includes("persist") ? 0.5 : 0);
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
