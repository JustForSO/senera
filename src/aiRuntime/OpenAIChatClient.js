import OpenAI from "openai";

import { getDefaultOpenAIConfig } from "./OpenAIConfig.js";

export class OpenAIChatClient {
  constructor(config = {}, options = {}) {
    this.config = {
      ...getDefaultOpenAIConfig(),
      ...(config ?? {})
    };
    this.client = options.client ?? createDefaultOpenAIClient(this.config);
  }

  async generateText(options) {
    const request = buildChatCompletionRequest(this.config, options);
    const stream = await this.client.chat.completions.create(request, {
      signal: options?.signal
    });
    let text = "";
    let chunkCount = 0;
    let finishReason = null;

    emitEvent(options?.onEvent, {
      type: "stream.started",
      request: summarizeRequest(request)
    });

    for await (const chunk of stream) {
      chunkCount += 1;
      const choice = chunk.choices?.[0] ?? null;
      const delta = choice?.delta?.content ?? "";

      if (delta) {
        text += delta;
        emitEvent(options?.onEvent, {
          type: "stream.delta",
          delta,
          text,
          chunkIndex: chunkCount,
          chunk
        });
      }

      if (choice?.finish_reason) {
        finishReason = choice.finish_reason;
      }
    }

    const result = {
      text,
      chunkCount,
      finishReason,
      request: summarizeRequest(request)
    };

    emitEvent(options?.onEvent, {
      type: "stream.completed",
      ...result
    });

    return result;
  }
}

export function buildChatCompletionRequest(defaultConfig, options = {}) {
  const messages = normalizeMessages(options.messages);
  if (messages.length === 0) {
    throw new Error("OpenAI chat completions require at least one message.");
  }

  const model = options.model ?? defaultConfig.model;
  const temperature = options.temperature ?? defaultConfig.temperature;
  const maxOutputTokens = options.maxOutputTokens ?? defaultConfig.maxOutputTokens;
  const request = {
    model,
    messages,
    temperature,
    stream: true
  };

  if (typeof maxOutputTokens === "number" && maxOutputTokens >= 0) {
    request.max_tokens = maxOutputTokens;
  }

  return request;
}

function createDefaultOpenAIClient(config) {
  if (typeof config.apiKey !== "string" || config.apiKey.length === 0) {
    throw new Error("OpenAIChatClient requires a non-empty apiKey.");
  }

  return new OpenAI({
    apiKey: config.apiKey,
    baseURL: config.baseURL
  });
}

function normalizeMessages(messages) {
  if (!Array.isArray(messages)) {
    return [];
  }

  return messages.map((message, index) => {
    if (!message || typeof message !== "object") {
      throw new Error(`Chat message at index ${index} must be an object.`);
    }

    if (typeof message.role !== "string" || message.role.length === 0) {
      throw new Error(`Chat message at index ${index} is missing a role.`);
    }

    if (typeof message.content !== "string") {
      throw new Error(`Chat message at index ${index} must provide string content.`);
    }

    return {
      role: message.role,
      content: message.content,
      ...(typeof message.name === "string" && message.name.length > 0
        ? { name: message.name }
        : {})
    };
  });
}

function summarizeRequest(request) {
  return {
    model: request.model,
    temperature: request.temperature ?? null,
    maxOutputTokens: typeof request.max_tokens === "number" ? request.max_tokens : null,
    messageCount: request.messages.length
  };
}

function emitEvent(handler, event) {
  if (typeof handler === "function") {
    handler(event);
  }
}
