import assert from "node:assert/strict";

import {
  RuntimeSessionEngine,
  XmlRuntimeDecisionResolver
} from "../src/index.js";

const projectRoot = process.cwd();

async function runCase(name, fn) {
  try {
    await fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    throw error;
  }
}

await runCase("uses turnDirectiveResolver to constrain allowed roots and repairs a disallowed tool_calls into answer", async () => {
  const toolCatalog = {
    async buildSharedContextXml() {
      return "<shared_context><summary>test</summary></shared_context>";
    }
  };

  const decisionResolver = new XmlRuntimeDecisionResolver({
    projectRoot,
    toolCatalog
  });

  const responses = [
    {
      phasePrefix: "decision",
      text: [
        "<tool_calls>",
        "  <tool_call tool=\"runtime.search_tools\" id=\"call_1\">",
        "    <arguments>",
        "      <query>find something</query>",
        "    </arguments>",
        "  </tool_call>",
        "</tool_calls>"
      ].join("\n")
    },
    {
      phasePrefix: "repair_1",
      text: [
        "<answer>",
        "  <content>OK</content>",
        "</answer>"
      ].join("\n")
    }
  ];

  const engine = new RuntimeSessionEngine({
    toolCatalog,
    decisionResolver,
    // Force this turn to allow only <answer>.
    turnDirectiveResolver: {
      async resolve() {
        return {
          allowedKinds: ["answer"],
          preferredKind: "answer",
          confidence: "high",
          reasons: ["No tools needed."],
          summary: "Preferred output: <answer>."
        };
      }
    },
    generateModelTurn: async (phase, _messages) => {
      const next = responses.shift();
      if (!next) {
        throw new Error(`No fake model response remaining for phase ${phase}`);
      }
      assert.ok(String(phase).startsWith(next.phasePrefix));
      return {
        text: next.text,
        chunkCount: 1,
        finishReason: "stop",
        request: { model: "fake", temperature: null, maxOutputTokens: null, messageCount: 0 }
      };
    },
    buildToolExecutionFollowUpXml: () => "",
    buildPlanningFollowUpXml: () => "",
    buildDecisionStagePrompt: () => "stage prompt"
  });

  const result = await engine.run({
    userInput: "do it",
    systemPrompt: "",
    options: {
      projectRoot,
      xmlRuntime: {}
    }
  });

  assert.equal(result.mode, "answer");
  assert.equal(result.answer, "OK");
});
