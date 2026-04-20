import assert from "node:assert/strict";

import { OpenAIChatClient } from "../src/index.js";

async function runCase(name, fn) {
  try {
    await fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    throw error;
  }
}

await runCase("omits max_tokens when maxOutputTokens is -1 and aggregates streamed deltas", async () => {
  const capturedRequests = [];
  const events = [];
  const client = new OpenAIChatClient(
    {
      apiKey: "test-key",
      baseURL: "https://example.com/v1",
      model: "fake-model",
      temperature: 0.4,
      maxOutputTokens: -1
    },
    {
      client: {
        chat: {
          completions: {
            async create(request) {
              capturedRequests.push(request);
              return createStream([
                createChunk("he"),
                createChunk("llo", "stop")
              ]);
            }
          }
        }
      }
    }
  );

  const result = await client.generateText({
    messages: [{ role: "user", content: "say hello" }],
    onEvent: (event) => events.push(event)
  });

  assert.equal(capturedRequests.length, 1);
  assert.equal(capturedRequests[0].stream, true);
  assert.equal("max_tokens" in capturedRequests[0], false);
  assert.equal(result.text, "hello");
  assert.equal(result.chunkCount, 2);
  assert.equal(result.finishReason, "stop");
  assert.equal(events.filter((event) => event.type === "stream.delta").length, 2);
});

await runCase("sends max_tokens when maxOutputTokens override is provided", async () => {
  let capturedRequest = null;
  const client = new OpenAIChatClient(
    {
      apiKey: "test-key",
      baseURL: "https://example.com/v1",
      model: "fake-model",
      temperature: 0.4,
      maxOutputTokens: -1
    },
    {
      client: {
        chat: {
          completions: {
            async create(request) {
              capturedRequest = request;
              return createStream([createChunk("ok", "stop")]);
            }
          }
        }
      }
    }
  );

  const result = await client.generateText({
    messages: [{ role: "user", content: "say ok" }],
    maxOutputTokens: 256
  });

  assert.equal(capturedRequest?.max_tokens, 256);
  assert.equal(result.text, "ok");
});

function createChunk(content, finishReason = null) {
  return {
    choices: [
      {
        delta: {
          content
        },
        finish_reason: finishReason,
        index: 0
      }
    ]
  };
}

async function* createStream(chunks) {
  for (const chunk of chunks) {
    yield chunk;
  }
}
