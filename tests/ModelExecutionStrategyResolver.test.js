import assert from "node:assert/strict";

import { ModelExecutionStrategyResolver } from "../src/index.js";
import { asArray, parseXmlRoot } from "./helpers/XmlTestUtils.js";

const projectRoot = process.cwd();

class FakeChatClient {
  constructor(responses) {
    this.responses = [...responses];
    this.calls = [];
  }

  async generateText(options = {}) {
    const response = this.responses.shift();
    if (!response) {
      throw new Error("No fake strategy-agent response remaining.");
    }

    this.calls.push({
      phase: options.phase ?? null,
      messages: structuredClone(options.messages)
    });

    return {
      text: response.text,
      chunkCount: 1,
      finishReason: "stop",
      request: {
        model: options.model ?? "fake-model",
        temperature: options.temperature ?? null,
        maxOutputTokens: options.maxOutputTokens ?? null,
        messageCount: Array.isArray(options.messages) ? options.messages.length : 0
      }
    };
  }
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

await runCase("resolves a valid execution strategy through the model sub-agent", async () => {
  const chatClient = new FakeChatClient([
    {
      text: [
        "<execution_strategy>",
        "  <recommended_mode>plan_then_act</recommended_mode>",
        "  <complexity>high</complexity>",
        "  <risk_level>medium</risk_level>",
        "  <reasons>",
        "    <item>The request explicitly asks for staged execution.</item>",
        "  </reasons>",
        "</execution_strategy>"
      ].join("\n")
    }
  ]);
  const resolver = new ModelExecutionStrategyResolver({
    projectRoot,
    chatClient
  });

  const strategy = await resolver.resolve({
    userInput: "先规划再执行这个任务",
    tools: [],
    toolExposure: {
      prioritizedToolNames: []
    },
    memoryRouting: {},
    mcpContext: {}
  });

  assert.equal(strategy.recommendedMode, "plan_then_act");
  assert.equal(strategy.complexity, "high");
  assert.equal(strategy.riskLevel, "medium");
  assert.equal(strategy.sourceKind, "model_subagent");
  assert.ok(strategy.rawXml?.includes("<execution_strategy>"));
  assert.equal(chatClient.calls[0]?.phase, "execution_strategy");
});

await runCase("repairs an invalid strategy reply back into strict execution-strategy xml", async () => {
  const chatClient = new FakeChatClient([
    {
      text: "直接回答就行。"
    },
    {
      text: [
        "<execution_strategy>",
        "  <recommended_mode>answer_directly</recommended_mode>",
        "  <complexity>low</complexity>",
        "  <risk_level>low</risk_level>",
        "  <reasons>",
        "    <item>No tool use is likely required.</item>",
        "  </reasons>",
        "</execution_strategy>"
      ].join("\n")
    }
  ]);
  const resolver = new ModelExecutionStrategyResolver({
    projectRoot,
    chatClient,
    maxRepairAttempts: 1
  });

  const strategy = await resolver.resolve({
    userInput: "解释什么是 XML",
    tools: [],
    toolExposure: {
      prioritizedToolNames: []
    },
    memoryRouting: {},
    mcpContext: {}
  });

  assert.equal(strategy.recommendedMode, "answer_directly");
  assert.equal(chatClient.calls.length, 2);
  assert.equal(chatClient.calls[1]?.phase, "execution_strategy_repair_1");

  const diagnostic = parseXmlRoot(
    chatClient.calls[1]?.messages.at(-1)?.content ?? "",
    "diagnostic",
    { projectRoot }
  );
  assert.equal(diagnostic.expected_output?.stage, "execution_strategy");
  assert.deepEqual(asArray(diagnostic.expected_output?.allowed_modes?.item), ["execution_strategy"]);
  assert.deepEqual(asArray(diagnostic.expected_output?.protocol_kinds?.item), ["xml"]);
});
