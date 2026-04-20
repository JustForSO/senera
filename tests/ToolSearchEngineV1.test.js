import assert from "node:assert/strict";

import { ToolSearchEngineV1 } from "../src/aiRuntime/toolSearch/ToolSearchEngineV1.js";

async function runCase(name, fn) {
  try {
    await fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    throw error;
  }
}

function createFakeEmbeddingsClient() {
  const stats = {
    embedTextCalls: 0,
    embedTextsCalls: 0
  };

  function embedOne(text) {
    const value = String(text ?? "").toLowerCase();
    const memory = (value.includes("memory") ? 1 : 0) + (value.includes("persist") ? 0.5 : 0);
    const scene = (value.includes("scene") ? 1 : 0) + (value.includes("spatial") ? 0.5 : 0);
    return [memory, scene];
  }

  return {
    stats,
    async embedText(text) {
      stats.embedTextCalls += 1;
      return embedOne(text);
    },
    async embedTexts(texts) {
      stats.embedTextsCalls += 1;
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

await runCase("ranks tools via vector similarity and caches tool embeddings", async () => {
  const embeddingsClient = createFakeEmbeddingsClient();
  const embeddingsRepository = createInMemoryEmbeddingsRepository();
  const engine = new ToolSearchEngineV1({
    config: {
      candidates: { maxCandidates: 20, maxRerankCandidates: 10 },
      embeddings: { enabled: true, model: "fake-embed-1", batchSize: 16, cache: { enabled: true } },
      rerank: { enabled: false, model: "fake-rerank-1", maxDocuments: 10 },
      weights: { lexical: 0, vector: 1 }
    },
    embeddingsClient,
    embeddingsRepository
  });

  const tools = [
    {
      name: "structured.persist_note",
      title: "Persist Structured Note",
      description: "Persist durable framework notes into shared memory.",
      inputTypeSummary: "{ note: string }",
      intentSummary: "operations write; subjects shared memory",
      contractSummary: "writes memory_bank"
    },
    {
      name: "orbital.vector_scan",
      title: "Vector Scan",
      description: "Inspect scene vectors around a spatial anchor.",
      inputTypeSummary: "{ anchorRef: string }",
      intentSummary: "operations retrieve; subjects scene vectors",
      contractSummary: "reads scene_memory"
    }
  ];

  const first = await engine.search(tools, "persist framework memory", { maxResults: 2 });
  assert.equal(first[0]?.name, "structured.persist_note");
  assert.equal(embeddingsClient.stats.embedTextsCalls, 1);

  const second = await engine.search(tools, "persist framework memory", { maxResults: 2 });
  assert.equal(second[0]?.name, "structured.persist_note");
  // Tool embeddings should come from cache; only query embedding is re-computed.
  assert.equal(embeddingsClient.stats.embedTextsCalls, 1);
});

await runCase("applies rerank results over the initial vector scoring", async () => {
  const embeddingsClient = createFakeEmbeddingsClient();
  const embeddingsRepository = createInMemoryEmbeddingsRepository();
  const rerankClient = {
    async rerank() {
      return [
        { index: 0, score: 0.1 },
        { index: 1, score: 0.9 }
      ];
    }
  };

  const engine = new ToolSearchEngineV1({
    config: {
      candidates: { maxCandidates: 20, maxRerankCandidates: 10 },
      embeddings: { enabled: true, model: "fake-embed-1", batchSize: 16, cache: { enabled: true } },
      rerank: { enabled: true, model: "fake-rerank-1", maxDocuments: 10 },
      weights: { lexical: 0, vector: 1 }
    },
    embeddingsClient,
    rerankClient,
    embeddingsRepository
  });

  const tools = [
    {
      name: "structured.persist_note",
      title: "Persist Structured Note",
      description: "Persist durable framework notes into shared memory.",
      inputTypeSummary: "{ note: string }",
      intentSummary: "operations write; subjects shared memory",
      contractSummary: "writes memory_bank"
    },
    {
      name: "orbital.vector_scan",
      title: "Vector Scan",
      description: "Inspect scene vectors around a spatial anchor.",
      inputTypeSummary: "{ anchorRef: string }",
      intentSummary: "operations retrieve; subjects scene vectors",
      contractSummary: "reads scene_memory"
    }
  ];

  const result = await engine.search(tools, "persist framework memory", { maxResults: 2 });
  assert.equal(result[0]?.name, "orbital.vector_scan");
});

