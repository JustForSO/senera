import { createHash } from "node:crypto";

const DEFAULT_MAX_CANDIDATES = 60;
const DEFAULT_MAX_RERANK_CANDIDATES = 24;
const EXACT_NAME_BOOST = 2;

export class ToolSearchEngineV1 {
  constructor(options = {}) {
    this.config = normalizeToolSearchV1Config(options.config);
    this.embeddingsClient = options.embeddingsClient ?? null;
    this.rerankClient = options.rerankClient ?? null;
    this.embeddingsRepository = options.embeddingsRepository ?? null;
  }

  async search(tools, query, options = {}) {
    const normalizedQuery = typeof query === "string" ? query.trim() : "";
    const normalizedQueryLower = normalizedQuery.toLowerCase();
    const maxResults = normalizePositiveInteger(options.maxResults, 6);

    if (normalizedQuery.length === 0 || maxResults <= 0) {
      return [];
    }

    const toolList = Array.isArray(tools) ? tools : [];
    if (toolList.length === 0) {
      return [];
    }

    const vectorAvailable = Boolean(this.embeddingsClient) && this.config.embeddings.enabled === true;
    if (!vectorAvailable) {
      return [];
    }

    const rerankAvailable = Boolean(this.rerankClient) && this.config.rerank.enabled === true;
    const vectorScores = await scoreToolsWithEmbeddings({
      tools: toolList,
      query: normalizedQuery,
      embeddingsClient: this.embeddingsClient,
      embeddingsRepository: this.config.embeddings.cache.enabled !== false ? this.embeddingsRepository : null,
      model: this.config.embeddings.model,
      batchSize: this.config.embeddings.batchSize
    });

    const combined = toolList.map((tool, index) => {
      const vector = vectorScores[index] ?? null;
      const similarity = typeof vector?.similarity === "number" ? vector.similarity : 0;
      const score = clamp01((similarity + 1) / 2);
      const toolName = String(tool?.name ?? "");
      const exactNameBoost = toolName.length > 0 && toolName.toLowerCase() === normalizedQueryLower
        ? EXACT_NAME_BOOST
        : 0;
      return {
        tool,
        score: score + exactNameBoost,
        reasons: [
          ...(vector?.reasons ?? []),
          ...(exactNameBoost > 0 ? ["Exact tool name match."] : [])
        ]
      };
    });

    combined.sort((left, right) => (
      right.score - left.score
      || String(left.tool?.name ?? "").localeCompare(String(right.tool?.name ?? ""))
    ));

    const maxCandidates = normalizePositiveInteger(this.config.candidates.maxCandidates, DEFAULT_MAX_CANDIDATES);
    const candidates = combined.slice(0, Math.min(maxCandidates, combined.length));

    if (!rerankAvailable || candidates.length === 0) {
      return candidates.slice(0, maxResults).map((item) => item.tool);
    }

    const rerankLimit = Math.min(
      candidates.length,
      normalizePositiveInteger(this.config.candidates.maxRerankCandidates, DEFAULT_MAX_RERANK_CANDIDATES),
      normalizePositiveInteger(this.config.rerank.maxDocuments, DEFAULT_MAX_RERANK_CANDIDATES)
    );
    const rerankCandidates = candidates.slice(0, rerankLimit);
    const rerankDocs = rerankCandidates.map((item) => buildToolRerankDocument(item.tool));
    const rerankResults = await this.rerankClient.rerank({
      query: normalizedQuery,
      documents: rerankDocs,
      topN: rerankLimit,
      ...(typeof this.config.rerank.model === "string" && this.config.rerank.model.trim().length > 0
        ? { model: this.config.rerank.model.trim() }
        : {})
    });

    const byIndex = new Map(rerankResults.map((result) => [result.index, result.score]));
    const reranked = rerankCandidates
      .map((item, index) => {
        const score = byIndex.get(index);
        return {
          ...item,
          score: typeof score === "number" ? score : item.score
        };
      })
      .sort((left, right) => (
        right.score - left.score
        || String(left.tool?.name ?? "").localeCompare(String(right.tool?.name ?? ""))
      ));

    return reranked.slice(0, maxResults).map((item) => item.tool);
  }
}

function normalizeToolSearchV1Config(input = {}) {
  const value = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const candidates = value.candidates && typeof value.candidates === "object" && !Array.isArray(value.candidates)
    ? value.candidates
    : {};
  const embeddings = value.embeddings && typeof value.embeddings === "object" && !Array.isArray(value.embeddings)
    ? value.embeddings
    : {};
  const rerank = value.rerank && typeof value.rerank === "object" && !Array.isArray(value.rerank)
    ? value.rerank
    : {};

  return {
    candidates: {
      maxCandidates: normalizePositiveInteger(candidates.maxCandidates, DEFAULT_MAX_CANDIDATES),
      maxRerankCandidates: normalizePositiveInteger(candidates.maxRerankCandidates, DEFAULT_MAX_RERANK_CANDIDATES)
    },
    embeddings: {
      enabled: embeddings.enabled === true,
      model: typeof embeddings.model === "string" ? embeddings.model : "",
      batchSize: normalizePositiveInteger(embeddings.batchSize, 32),
      cache: {
        enabled: embeddings.cache?.enabled !== false
      }
    },
    rerank: {
      enabled: rerank.enabled === true,
      model: typeof rerank.model === "string" ? rerank.model : "",
      maxDocuments: normalizePositiveInteger(rerank.maxDocuments, DEFAULT_MAX_RERANK_CANDIDATES)
    }
  };
}

function normalizePositiveInteger(value, fallback) {
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

function clamp01(value) {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(1, value));
}

function buildToolRerankDocument(tool) {
  const parts = [
    tool?.name,
    tool?.title,
    tool?.description,
    tool?.inputTypeSummary,
    ...(Array.isArray(tool?.requiredInputs) ? tool.requiredInputs.map((name) => `required:${name}`) : []),
    ...(Array.isArray(tool?.optionalInputs) ? tool.optionalInputs.map((name) => `optional:${name}`) : []),
    ...(Array.isArray(tool?.whenToUse) ? tool.whenToUse : [])
  ]
    .filter((value) => typeof value === "string" && value.trim().length > 0);

  return parts.join("\n").slice(0, 6_000);
}

async function scoreToolsWithEmbeddings(input) {
  const model = typeof input.model === "string" && input.model.trim().length > 0 ? input.model.trim() : undefined;
  const batchSize = normalizePositiveInteger(input.batchSize, 32);

  const queryEmbedding = await input.embeddingsClient.embedText(input.query, {
    ...(model ? { model } : {}),
    batchSize: 1
  });

  const cache = await loadToolEmbeddingsCache(input.embeddingsRepository, model);
  const toolDocs = input.tools.map((tool) => buildToolEmbeddingDocument(tool));
  const missingDocs = [];
  const missingKeys = [];

  for (const [index, tool] of input.tools.entries()) {
    const key = String(tool?.name ?? "");
    const doc = toolDocs[index];
    const hash = hashDocument(doc);
    const cached = cache.tools.get(key);
    if (cached && cached.hash === hash && Array.isArray(cached.embedding) && cached.embedding.length > 0) {
      continue;
    }
    missingDocs.push(doc);
    missingKeys.push({ key, hash });
  }

  if (missingDocs.length > 0) {
    const embeddings = await input.embeddingsClient.embedTexts(missingDocs, {
      ...(model ? { model } : {}),
      batchSize
    });
    for (const [idx, item] of missingKeys.entries()) {
      cache.tools.set(item.key, {
        hash: item.hash,
        embedding: embeddings[idx] ?? []
      });
    }
    await persistToolEmbeddingsCache(input.embeddingsRepository, cache, model);
  }

  return input.tools.map((tool) => {
    const key = String(tool?.name ?? "");
    const stored = cache.tools.get(key);
    if (!stored || !Array.isArray(stored.embedding) || stored.embedding.length === 0) {
      return {
        similarity: 0,
        reasons: []
      };
    }
    const similarity = cosineSimilarity(queryEmbedding, stored.embedding);
    return {
      similarity,
      reasons: [`Vector similarity: ${similarity.toFixed(4)}`]
    };
  });
}

function buildToolEmbeddingDocument(tool) {
  const parts = [
    `name: ${String(tool?.name ?? "")}`.trim(),
    typeof tool?.title === "string" ? `title: ${tool.title}` : "",
    typeof tool?.description === "string" ? `description: ${tool.description}` : "",
    typeof tool?.intentSummary === "string" ? `intent: ${tool.intentSummary}` : "",
    typeof tool?.contractSummary === "string" ? `contract: ${tool.contractSummary}` : "",
    typeof tool?.inputTypeSummary === "string" ? `inputs: ${tool.inputTypeSummary}` : "",
    Array.isArray(tool?.whenToUse) && tool.whenToUse.length > 0 ? `when: ${tool.whenToUse.join("; ")}` : ""
  ].filter((value) => typeof value === "string" && value.trim().length > 0);

  return parts.join("\n").slice(0, 8_000);
}

function hashDocument(document) {
  return createHash("sha256").update(String(document ?? ""), "utf8").digest("hex");
}

async function loadToolEmbeddingsCache(repository, model) {
  const empty = {
    model: model ?? null,
    tools: new Map()
  };
  if (!repository || typeof repository.readEmbeddings !== "function") {
    return empty;
  }

  const stored = await repository.readEmbeddings();
  if (!stored || typeof stored !== "object") {
    return empty;
  }

  const storedModel = typeof stored.model === "string" ? stored.model : null;
  if (model && storedModel && storedModel !== model) {
    return empty;
  }

  const tools = stored.tools && typeof stored.tools === "object" && !Array.isArray(stored.tools) ? stored.tools : {};
  const map = new Map();
  for (const [key, item] of Object.entries(tools)) {
    if (!item || typeof item !== "object") {
      continue;
    }
    map.set(key, {
      hash: typeof item.hash === "string" ? item.hash : null,
      embedding: Array.isArray(item.embedding) ? item.embedding : []
    });
  }

  return {
    model: storedModel ?? model ?? null,
    tools: map
  };
}

async function persistToolEmbeddingsCache(repository, cache, model) {
  if (!repository || typeof repository.writeEmbeddings !== "function") {
    return;
  }

  const tools = {};
  for (const [key, item] of cache.tools.entries()) {
    tools[key] = {
      ...(typeof item.hash === "string" ? { hash: item.hash } : {}),
      embedding: Array.isArray(item.embedding) ? item.embedding : []
    };
  }

  await repository.writeEmbeddings({
    ...(model ? { model } : {}),
    updatedAt: new Date().toISOString(),
    tools
  });
}

function cosineSimilarity(a, b) {
  const len = Math.min(Array.isArray(a) ? a.length : 0, Array.isArray(b) ? b.length : 0);
  if (len === 0) {
    return 0;
  }

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < len; i += 1) {
    const av = typeof a[i] === "number" ? a[i] : 0;
    const bv = typeof b[i] === "number" ? b[i] : 0;
    dot += av * bv;
    normA += av * av;
    normB += bv * bv;
  }

  if (normA === 0 || normB === 0) {
    return 0;
  }

  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}
