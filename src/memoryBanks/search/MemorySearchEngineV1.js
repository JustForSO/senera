import { createHash } from "node:crypto";

import { buildMemoryEntrySearchCorpus, uniqueStrings } from "../MemoryText.js";

const DEFAULT_MAX_CANDIDATES = 60;
const DEFAULT_MAX_RERANK_CANDIDATES = 24;
const DEFAULT_MAX_RERANK_DOCUMENTS = 24;

export class MemorySearchEngineV1 {
  constructor(options = {}) {
    this.config = normalizeMemorySearchV1Config(options.config);
    this.embeddingsClient = options.embeddingsClient ?? null;
    this.rerankClient = options.rerankClient ?? null;
    this.embeddingsRepository = options.embeddingsRepository ?? null;
  }

  async search(entries, query, options = {}) {
    const normalizedQuery = typeof query === "string" ? query.trim() : "";
    const limit = normalizePositiveInteger(options.limit, 8);
    if (normalizedQuery.length === 0) {
      throw new Error("MemorySearchEngineV1.search requires a non-empty query string.");
    }

    const entryList = Array.isArray(entries) ? entries : [];
    if (entryList.length === 0 || limit <= 0) {
      return [];
    }

    const vectorAvailable = Boolean(this.embeddingsClient) && this.config.embeddings.enabled === true;
    if (!vectorAvailable) {
      throw new Error(
        "Memory search v1 requires embeddings. Enable memory.search.v1.embeddings and configure an embeddings client."
      );
    }

    const rerankAvailable = Boolean(this.rerankClient) && this.config.rerank.enabled === true;
    const vectorScores = await scoreEntriesWithEmbeddings({
      entries: entryList,
      query: normalizedQuery,
      embeddingsClient: this.embeddingsClient,
      embeddingsRepository: this.config.embeddings.cache.enabled !== false ? this.embeddingsRepository : null,
      model: this.config.embeddings.model,
      batchSize: this.config.embeddings.batchSize
    });

    const combined = entryList.map((entry, index) => {
      const vector = vectorScores[index] ?? null;
      const similarity = typeof vector?.similarity === "number" ? vector.similarity : 0;
      const score = clamp01((similarity + 1) / 2);
      return {
        entry,
        score,
        reasons: vector?.reasons ?? []
      };
    });

    combined.sort((left, right) => (
      right.score - left.score
      || String(right.entry?.updatedAt ?? "").localeCompare(String(left.entry?.updatedAt ?? ""))
      || String(left.entry?.entryId ?? "").localeCompare(String(right.entry?.entryId ?? ""))
    ));

    const maxCandidates = normalizePositiveInteger(this.config.candidates.maxCandidates, DEFAULT_MAX_CANDIDATES);
    const candidates = combined.slice(0, Math.min(maxCandidates, combined.length));

    if (!rerankAvailable || candidates.length === 0) {
      return candidates.slice(0, limit);
    }

    const rerankLimit = Math.min(
      candidates.length,
      normalizePositiveInteger(this.config.candidates.maxRerankCandidates, DEFAULT_MAX_RERANK_CANDIDATES),
      normalizePositiveInteger(this.config.rerank.maxDocuments, DEFAULT_MAX_RERANK_DOCUMENTS)
    );
    const rerankCandidates = candidates.slice(0, rerankLimit);
    const rerankDocs = rerankCandidates.map((item) => buildMemoryRerankDocument(item.entry));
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
          score: typeof score === "number" ? score : item.score,
          reasons: typeof score === "number"
            ? [`Rerank score: ${score.toFixed(4)}`, ...item.reasons]
            : item.reasons
        };
      })
      .sort((left, right) => (
        right.score - left.score
        || String(left.entry?.entryId ?? "").localeCompare(String(right.entry?.entryId ?? ""))
      ));

    return reranked.slice(0, limit);
  }
}

function normalizeMemorySearchV1Config(input = {}) {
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
      maxDocuments: normalizePositiveInteger(rerank.maxDocuments, DEFAULT_MAX_RERANK_DOCUMENTS)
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

function buildMemoryEmbeddingDocument(entry) {
  const parts = [
    typeof entry?.bankId === "string" ? `bank: ${entry.bankId}` : "",
    ...(buildMemoryEntrySearchCorpus(entry ?? {}).map((value) => String(value ?? "").trim()))
  ].filter((value) => typeof value === "string" && value.trim().length > 0);

  return parts.join("\n").slice(0, 8_000);
}

function buildMemoryRerankDocument(entry) {
  const parts = [
    typeof entry?.bankId === "string" ? `bank: ${entry.bankId}` : "",
    typeof entry?.importance === "number" ? `importance: ${entry.importance}/5` : "",
    typeof entry?.title === "string" ? `title: ${entry.title}` : "",
    typeof entry?.summary === "string" ? `summary: ${entry.summary}` : "",
    typeof entry?.content === "string" ? `content: ${entry.content}` : "",
    Array.isArray(entry?.tags) && entry.tags.length > 0 ? `tags: ${entry.tags.join(", ")}` : "",
    Array.isArray(entry?.entities) && entry.entities.length > 0 ? `entities: ${entry.entities.join(", ")}` : "",
    Array.isArray(entry?.aliases) && entry.aliases.length > 0 ? `aliases: ${entry.aliases.join(", ")}` : ""
  ].filter((value) => typeof value === "string" && value.trim().length > 0);

  return parts.join("\n").slice(0, 6_000);
}

async function scoreEntriesWithEmbeddings(input) {
  const model = typeof input.model === "string" && input.model.trim().length > 0 ? input.model.trim() : undefined;
  const batchSize = normalizePositiveInteger(input.batchSize, 32);

  const queryEmbedding = await input.embeddingsClient.embedText(input.query, {
    ...(model ? { model } : {}),
    batchSize: 1
  });

  const documents = input.entries.map((entry) => buildMemoryEmbeddingDocument(entry));
  const hashes = documents.map((doc) => hashDocument(doc));
  const cache = await loadEmbeddingsCache(input.embeddingsRepository, input.entries, model);
  const missingDocs = [];
  const missingIndexes = [];

  for (const [index, entry] of input.entries.entries()) {
    const cached = cache.get(entry.bankId)?.get(entry.entryId) ?? null;
    const hash = hashes[index];
    if (
      cached
      && cached.updatedAt === entry.updatedAt
      && typeof cached.hash === "string"
      && cached.hash === hash
      && Array.isArray(cached.embedding)
      && cached.embedding.length > 0
    ) {
      continue;
    }

    missingDocs.push(documents[index]);
    missingIndexes.push(index);
  }

  if (missingDocs.length > 0) {
    const embeddings = await input.embeddingsClient.embedTexts(missingDocs, {
      ...(model ? { model } : {}),
      batchSize
    });
    await persistEmbeddingsCache(input.embeddingsRepository, input.entries, embeddings, missingIndexes, hashes, model);
    for (const [localIndex, globalIndex] of missingIndexes.entries()) {
      const entry = input.entries[globalIndex];
      const embedding = embeddings[localIndex] ?? [];
      ensureCacheEntry(cache, entry.bankId).set(entry.entryId, {
        updatedAt: entry.updatedAt,
        hash: hashes[globalIndex],
        embedding
      });
    }
  }

  return input.entries.map((entry) => {
    const stored = cache.get(entry.bankId)?.get(entry.entryId) ?? null;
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

function hashDocument(document) {
  return createHash("sha256").update(String(document ?? ""), "utf8").digest("hex");
}

async function loadEmbeddingsCache(repository, entries, model) {
  const cache = new Map();
  if (!repository || typeof repository.readBankEmbeddings !== "function") {
    return cache;
  }

  const bankIds = uniqueStrings(entries.map((entry) => entry.bankId));
  for (const bankId of bankIds) {
    const stored = await repository.readBankEmbeddings(bankId);
    const storedModel = typeof stored?.model === "string" ? stored.model : null;
    if (model && storedModel && storedModel !== model) {
      continue;
    }

    const entriesMap = new Map();
    const storedEntries = stored?.entries && typeof stored.entries === "object" && !Array.isArray(stored.entries)
      ? stored.entries
      : {};

    for (const [entryId, item] of Object.entries(storedEntries)) {
      if (!item || typeof item !== "object") {
        continue;
      }
      entriesMap.set(entryId, {
        updatedAt: typeof item.updatedAt === "string" ? item.updatedAt : null,
        hash: typeof item.hash === "string" ? item.hash : null,
        embedding: Array.isArray(item.embedding) ? item.embedding : []
      });
    }

    cache.set(bankId, entriesMap);
  }

  return cache;
}

async function persistEmbeddingsCache(repository, entries, embeddings, indexes, hashes, model) {
  if (!repository || typeof repository.readBankEmbeddings !== "function" || typeof repository.writeBankEmbeddings !== "function") {
    return;
  }

  const touched = new Map();
  for (const globalIndex of indexes) {
    const entry = entries[globalIndex];
    touched.set(entry.bankId, true);
  }

  for (const bankId of touched.keys()) {
    const stored = await repository.readBankEmbeddings(bankId) ?? {};
    const nextEntries = stored.entries && typeof stored.entries === "object" && !Array.isArray(stored.entries)
      ? { ...stored.entries }
      : {};

    for (const [localIndex, globalIndex] of indexes.entries()) {
      const entry = entries[globalIndex];
      if (entry.bankId !== bankId) {
        continue;
      }
      nextEntries[entry.entryId] = {
        updatedAt: entry.updatedAt,
        hash: hashes[globalIndex],
        embedding: embeddings[localIndex] ?? []
      };
    }

    await repository.writeBankEmbeddings(bankId, {
      bankId,
      ...(model ? { model } : {}),
      updatedAt: new Date().toISOString(),
      entries: nextEntries
    });
  }
}

function ensureCacheEntry(cache, bankId) {
  const existing = cache.get(bankId);
  if (existing) {
    return existing;
  }
  const next = new Map();
  cache.set(bankId, next);
  return next;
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

