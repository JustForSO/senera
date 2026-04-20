import OpenAI from "openai";

export const DEFAULT_OPENAI_EMBEDDINGS_MODEL = "text-embedding-3-small";

export class OpenAIEmbeddingsClient {
  constructor(config = {}, options = {}) {
    this.config = {
      apiKey: typeof config.apiKey === "string" ? config.apiKey : "",
      baseURL: typeof config.baseURL === "string" ? config.baseURL : "",
      model: typeof config.model === "string" && config.model.trim().length > 0
        ? config.model.trim()
        : DEFAULT_OPENAI_EMBEDDINGS_MODEL,
      batchSize: Number.isInteger(config.batchSize) && config.batchSize > 0 ? config.batchSize : 32,
      timeoutMs: Number.isInteger(config.timeoutMs) && config.timeoutMs > 0 ? config.timeoutMs : null,
      maxRetries: Number.isInteger(config.maxRetries) && config.maxRetries >= 0 ? config.maxRetries : null,
      headers: config.headers && typeof config.headers === "object" && !Array.isArray(config.headers)
        ? normalizeHeaders(config.headers)
        : null
    };
    this.client = options.client ?? createDefaultOpenAIClient(this.config);
  }

  async embedText(text, options = {}) {
    const [embedding] = await this.embedTexts([text], options);
    return embedding ?? [];
  }

  async embedTexts(texts, options = {}) {
    const input = normalizeTexts(texts);
    if (input.length === 0) {
      return [];
    }

    const model = typeof options.model === "string" && options.model.trim().length > 0
      ? options.model.trim()
      : this.config.model;
    const batchSize = Number.isInteger(options.batchSize) && options.batchSize > 0
      ? options.batchSize
      : this.config.batchSize;
    const results = [];

    for (let i = 0; i < input.length; i += batchSize) {
      const batch = input.slice(i, i + batchSize);
      const response = await this.client.embeddings.create({
        model,
        input: batch,
        encoding_format: "float"
      }, {
        signal: options.signal
      });
      const embeddings = Array.isArray(response?.data)
        ? response.data.map((item) => (Array.isArray(item?.embedding) ? item.embedding : []))
        : [];
      if (embeddings.length !== batch.length) {
        throw new Error(`Embeddings API returned ${embeddings.length} embedding(s) for a batch of ${batch.length} input(s).`);
      }
      results.push(...embeddings);
    }

    return results;
  }
}

function createDefaultOpenAIClient(config) {
  if (typeof config.apiKey !== "string" || config.apiKey.trim().length === 0) {
    throw new Error("Embeddings client requires a non-empty apiKey.");
  }
  if (typeof config.baseURL !== "string" || config.baseURL.trim().length === 0) {
    throw new Error("Embeddings client requires a non-empty baseURL.");
  }

  return new OpenAI({
    apiKey: config.apiKey,
    baseURL: config.baseURL,
    ...(Number.isInteger(config.timeoutMs) && config.timeoutMs > 0 ? { timeout: config.timeoutMs } : {}),
    ...(Number.isInteger(config.maxRetries) && config.maxRetries >= 0 ? { maxRetries: config.maxRetries } : {}),
    ...(config.headers ? { defaultHeaders: config.headers } : {})
  });
}

function normalizeTexts(value) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item) => typeof item === "string" ? item : String(item ?? ""))
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function normalizeHeaders(value) {
  const headers = {};

  for (const [key, headerValue] of Object.entries(value ?? {})) {
    const normalizedKey = typeof key === "string" ? key.trim() : "";
    if (normalizedKey.length === 0) {
      continue;
    }
    const normalizedValue = typeof headerValue === "string" ? headerValue.trim() : "";
    if (normalizedValue.length === 0) {
      continue;
    }
    headers[normalizedKey] = normalizedValue;
  }

  return Object.keys(headers).length > 0 ? headers : null;
}
