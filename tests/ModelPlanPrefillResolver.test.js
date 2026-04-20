import assert from "node:assert/strict";

import { ModelPlanPrefillResolver } from "../src/index.js";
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
      throw new Error("No fake plan-prefill response remaining.");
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

await runCase("resolves a valid plan prefill through the model sub-agent", async () => {
  const chatClient = new FakeChatClient([
    {
      text: [
        "<plan>",
        "  <summary>Break the task into safe steps.</summary>",
        "  <steps>",
        "    <item>Confirm inputs and constraints.</item>",
        "    <item>Call the smallest necessary tools.</item>",
        "    <item>Synthesize the final answer.</item>",
        "  </steps>",
        "  <candidate_tools />",
        "  <completion_criteria>User receives the correct final answer.</completion_criteria>",
        "</plan>"
      ].join("\n")
    }
  ]);
  const resolver = new ModelPlanPrefillResolver({
    projectRoot,
    chatClient
  });

  const result = await resolver.resolve({
    userInput: "先规划一下，然后执行",
    executionStrategy: {
      recommendedMode: "plan_then_act",
      complexity: "high",
      riskLevel: "low",
      prefillPlan: true,
      reasons: []
    },
    toolExposure: {
      prioritizedToolNames: []
    },
    memoryRouting: {},
    mcpContext: {}
  });

  assert.equal(result.plan?.summary, "Break the task into safe steps.");
  assert.ok(result.rawXml?.includes("<plan>"));
  assert.equal(chatClient.calls[0]?.phase, "plan_prefill");
});

await runCase("repairs an invalid plan prefill reply back into strict plan xml", async () => {
  const chatClient = new FakeChatClient([
    {
      text: "我先说一下思路，然后再给你计划。"
    },
    {
      text: [
        "<plan>",
        "  <summary>Produce a compact execution plan.</summary>",
        "  <steps>",
        "    <item>Identify the next concrete step.</item>",
        "  </steps>",
        "  <candidate_tools />",
        "  <completion_criteria>The host can start executing tools safely.</completion_criteria>",
        "</plan>"
      ].join("\n")
    }
  ]);
  const resolver = new ModelPlanPrefillResolver({
    projectRoot,
    chatClient,
    maxRepairAttempts: 1
  });

  const result = await resolver.resolve({
    userInput: "规划一下怎么做",
    executionStrategy: {
      recommendedMode: "plan_then_act",
      complexity: "medium",
      riskLevel: "low",
      prefillPlan: true,
      reasons: []
    },
    toolExposure: {
      prioritizedToolNames: []
    },
    memoryRouting: {},
    mcpContext: {}
  });

  assert.equal(result.plan?.summary, "Produce a compact execution plan.");
  assert.equal(chatClient.calls.length, 2);
  assert.equal(chatClient.calls[1]?.phase, "plan_prefill_repair_1");

  const diagnostic = parseXmlRoot(
    chatClient.calls[1]?.messages.at(-1)?.content ?? "",
    "diagnostic",
    { projectRoot }
  );
  assert.equal(diagnostic.expected_output?.stage, "plan_prefill");
  assert.deepEqual(asArray(diagnostic.expected_output?.allowed_modes?.item), ["plan"]);
  assert.deepEqual(asArray(diagnostic.expected_output?.protocol_kinds?.item), ["xml"]);
});

