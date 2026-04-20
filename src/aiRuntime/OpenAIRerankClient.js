export const DEFAULT_OPENAI_RERANK_PATH = "/rerank";

export class OpenAIRerankClient {
  constructor(config = {}) {
    this.config = {
      apiKey: typeof config.apiKey === "string" ? config.apiKey : "",
      baseURL: typeof config.baseURL === "string" ? config.baseURL : "",
      model: typeof config.model === "string" && config.model.trim().length > 0 ? config.model.trim() : "rerank-1",
      path: typeof config.path === "string" && config.path.trim().length > 0 ? config.path.trim() : DEFAULT_OPENAI_RERANK_PATH,
      timeoutMs: Number.isInteger(config.timeoutMs) && config.timeoutMs > 0 ? config.timeoutMs : null,
      maxRetries: Number.isInteger(config.maxRetries) && config.maxRetries >= 0 ? config.maxRetries : 0,
      headers: config.headers && typeof config.headers === "object" && !Array.isArray(config.headers)
        ? normalizeHeaders(config.headers)
        : null
    };
  }

  async rerank(input, options = {}) {
    const query = typeof input?.query === "string" ? input.query : "";
    const documents = normalizeDocuments(input?.documents);
    const topN = Number.isInteger(input?.topN) && input.topN > 0 ? input.topN : null;

    if (query.trim().length === 0) {
      throw new Error("Rerank requires a non-empty query.");
    }
    if (documents.length === 0) {
      return [];
    }

    const model = typeof input?.model === "string" && input.model.trim().length > 0
      ? input.model.trim()
      : this.config.model;
    const url = joinUrl(this.config.baseURL, this.config.path);
    const payload = {
      model,
      query,
      documents,
      ...(topN ? { top_n: topN } : {})
    };

    const maxRetries = Number.isInteger(this.config.maxRetries) && this.config.maxRetries >= 0
      ? this.config.maxRetries
      : 0;

    let lastError = null;
    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      try {
        const signal = buildCompositeSignal(options.signal, this.config.timeoutMs);
        const response = await fetch(url, {
          method: "POST",
          headers: buildHeaders(this.config.apiKey, this.config.headers, options.headers),
          body: JSON.stringify(payload),
          signal
        });

        if (!response.ok) {
          const body = await safeReadText(response);
          const error = new Error(`Rerank API request failed: HTTP ${response.status}. ${body}`.trim());

          if (attempt < maxRetries && isRetryableStatus(response.status)) {
            lastError = error;
            await backoffDelay(attempt);
            continue;
          }

          throw error;
        }

        const json = await response.json();
        return normalizeRerankResults(json);
      } catch (error) {
        if (attempt >= maxRetries) {
          throw error;
        }

        // Network failures (or aborts) are retried only when not explicitly aborted.
        if (options.signal?.aborted) {
          throw error;
        }

        lastError = error;
        await backoffDelay(attempt);
      }
    }

    throw lastError ?? new Error("Rerank request failed.");
  }
}

function normalizeDocuments(value) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item) => typeof item === "string" ? item : String(item ?? ""))
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function buildHeaders(apiKey, defaultHeaders, extraHeaders) {
  const headers = {
    "Content-Type": "application/json"
  };

  if (typeof apiKey === "string" && apiKey.trim().length > 0) {
    headers.Authorization = `Bearer ${apiKey.trim()}`;
  }

  if (defaultHeaders && typeof defaultHeaders === "object" && !Array.isArray(defaultHeaders)) {
    for (const [key, value] of Object.entries(defaultHeaders)) {
      if (typeof value === "string" && value.length > 0) {
        headers[key] = value;
      }
    }
  }

  if (extraHeaders && typeof extraHeaders === "object" && !Array.isArray(extraHeaders)) {
    for (const [key, value] of Object.entries(extraHeaders)) {
      if (typeof value === "string" && value.length > 0) {
        headers[key] = value;
      }
    }
  }

  return headers;
}

function joinUrl(baseURL, path) {
  const base = typeof baseURL === "string" ? baseURL.trim().replace(/\/+$/g, "") : "";
  const suffix = typeof path === "string" ? path.trim() : "";
  if (base.length === 0) {
    throw new Error("Rerank client requires a non-empty baseURL.");
  }
  if (suffix.length === 0) {
    return base;
  }
  return suffix.startsWith("/") ? `${base}${suffix}` : `${base}/${suffix}`;
}

function normalizeRerankResults(value) {
  const results = Array.isArray(value?.results) ? value.results : [];
  const normalized = [];

  for (const item of results) {
    if (!item || typeof item !== "object") {
      continue;
    }
    const index = Number.isInteger(item.index) ? item.index : null;
    const score = typeof item.score === "number"
      ? item.score
      : typeof item.relevance_score === "number"
        ? item.relevance_score
        : null;
    if (index === null || score === null) {
      continue;
    }
    normalized.push({ index, score });
  }

  return normalized;
}

async function safeReadText(response) {
  try {
    const text = await response.text();
    return text.length > 0 ? text : "";
  } catch {
    return "";
  }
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

function buildCompositeSignal(signal, timeoutMs) {
  const timeout = Number.isInteger(timeoutMs) && timeoutMs > 0 ? timeoutMs : null;
  if (!timeout && !signal) {
    return undefined;
  }

  if (timeout && signal) {
    return AbortSignal.any([signal, AbortSignal.timeout(timeout)]);
  }

  return timeout ? AbortSignal.timeout(timeout) : signal;
}

function isRetryableStatus(status) {
  return status === 408 || status === 409 || status === 429 || (status >= 500 && status <= 599);
}

async function backoffDelay(attempt) {
  const ms = Math.min(2_000, 150 * (attempt + 1));
  if (ms <= 0) {
    return;
  }
  await new Promise((resolve) => setTimeout(resolve, ms));
}
