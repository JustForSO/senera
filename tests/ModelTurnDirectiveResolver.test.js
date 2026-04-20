import assert from "node:assert/strict";

import { ModelTurnDirectiveResolver } from "../src/index.js";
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
      throw new Error("No fake turn-directive response remaining.");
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

await runCase("resolves a valid turn directive through the model sub-agent", async () => {
  const chatClient = new FakeChatClient([
    {
      text: [
        "<turn_directive>",
        "  <allowed_kinds>",
        "    <item>answer</item>",
        "    <item>ask_user</item>",
        "  </allowed_kinds>",
        "  <preferred_kind>answer</preferred_kind>",
        "  <confidence>high</confidence>",
        "  <reasons>",
        "    <item>The request looks fully specified and safe to answer directly.</item>",
        "  </reasons>",
        "</turn_directive>"
      ].join("\n")
    }
  ]);
  const resolver = new ModelTurnDirectiveResolver({
    projectRoot,
    chatClient
  });

  const directive = await resolver.resolve({
    userInput: "解释一下 XML 是什么",
    stage: {
      name: "initial",
      allowedKinds: ["answer", "ask_user", "tool_calls", "plan"]
    },
    sharedContextXml: "<shared_context><summary>test</summary></shared_context>"
  });

  assert.deepEqual(directive.allowedKinds, ["answer", "ask_user"]);
  assert.equal(directive.preferredKind, "answer");
  assert.equal(directive.confidence, "high");
  assert.equal(directive.sourceKind, "model_subagent");
  assert.ok(directive.rawXml?.includes("<turn_directive>"));
});

await runCase("repairs a turn directive when it violates the stage allowed kinds constraint", async () => {
  const chatClient = new FakeChatClient([
    {
      text: [
        "<turn_directive>",
        "  <allowed_kinds>",
        "    <item>plan</item>",
        "  </allowed_kinds>",
        "  <preferred_kind>plan</preferred_kind>",
        "  <confidence>high</confidence>",
        "  <reasons>",
        "    <item>We should plan.</item>",
        "  </reasons>",
        "</turn_directive>"
      ].join("\n")
    },
    {
      text: [
        "<turn_directive>",
        "  <allowed_kinds>",
        "    <item>tool_calls</item>",
        "    <item>ask_user</item>",
        "  </allowed_kinds>",
        "  <preferred_kind>tool_calls</preferred_kind>",
        "  <confidence>medium</confidence>",
        "  <reasons>",
        "    <item>External IO might be required.</item>",
        "  </reasons>",
        "</turn_directive>"
      ].join("\n")
    }
  ]);
  const resolver = new ModelTurnDirectiveResolver({
    projectRoot,
    chatClient,
    maxRepairAttempts: 1
  });

  const directive = await resolver.resolve({
    userInput: "读取项目里的配置文件并总结",
    stage: {
      name: "after_plan",
      allowedKinds: ["answer", "ask_user", "tool_calls"]
    },
    sharedContextXml: "<shared_context><summary>test</summary></shared_context>"
  });

  assert.deepEqual(directive.allowedKinds.sort(), ["ask_user", "tool_calls"]);
  assert.equal(chatClient.calls.length, 2);
  assert.equal(chatClient.calls[1]?.phase, "turn_directive_repair_1");

  const diagnostic = parseXmlRoot(
    chatClient.calls[1]?.messages.at(-1)?.content ?? "",
    "diagnostic",
    { projectRoot }
  );
  assert.equal(diagnostic.expected_output?.stage, "turn_directive");
  assert.deepEqual(asArray(diagnostic.expected_output?.allowed_modes?.item), ["turn_directive"]);
});

