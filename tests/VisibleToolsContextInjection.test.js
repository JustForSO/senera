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

await runCase("injects per-turn visible tools context after runtime.search_tools reveals additional tools", async () => {
  const searchToolName = "runtime.search_tools";
  const revealedToolName = "text.echo";

  const tools = new Map([
    [
      searchToolName,
      {
        name: searchToolName,
        inputSchema: {
          type: "object",
          properties: { query: { type: "string", minLength: 1 } },
          required: ["query"],
          additionalProperties: false
        }
      }
    ],
    [
      revealedToolName,
      {
        name: revealedToolName,
        inputSchema: {
          type: "object",
          properties: { text: { type: "string", minLength: 1 } },
          required: ["text"],
          additionalProperties: false
        }
      }
    ]
  ]);

  const toolCatalog = {
    list() {
      return [...tools.values()].map((tool) => ({ name: tool.name }));
    },
    get(name) {
      const tool = tools.get(name);
      if (!tool) {
        throw new Error(`Unknown tool "${name}".`);
      }
      return tool;
    },
    listSkillPrompts(names) {
      return (Array.isArray(names) ? names : []).map((name) => ({
        name,
        title: name,
        description: `Skill for ${name}`,
        sections: [
          {
            title: "Input Signature",
            format: "code",
            language: "ts",
            content: `type Input = { ${name === searchToolName ? "query" : "text"}: string };`
          }
        ]
      }));
    },
    async execute(name, _input) {
      if (name === searchToolName) {
        return {
          summary: "revealed tools",
          outputs: {
            query: "echo",
            totalMatches: 1,
            hiddenToolCount: 0,
            matches: [
              {
                name: revealedToolName,
                title: "Echo",
                description: "Echo text",
                inputTypeSignature: "type Input = { text: string };",
                inputTypeSummary: "{ text: string }",
                providerSummary: "test",
                contractSummary: "test",
                intentSummary: "test",
                requiredInputs: ["text"],
                optionalInputs: [],
                whenToUse: [],
                whenNotToUse: [],
                successCriteria: []
              }
            ]
          },
          artifacts: []
        };
      }

      return {
        summary: "ok",
        outputs: {},
        artifacts: []
      };
    },
    async buildSharedContextXml() {
      return "<shared_context><summary>test</summary></shared_context>";
    }
  };

  const decisionResolver = new XmlRuntimeDecisionResolver({
    projectRoot,
    toolCatalog
  });

  const calls = [];
  const responses = [
    {
      phasePrefix: "decision",
      text: [
        "<tool_calls>",
        `  <tool_call tool=\"${searchToolName}\">`,
        "    <arguments>",
        "      <query>echo</query>",
        "    </arguments>",
        "  </tool_call>",
        "</tool_calls>"
      ].join("\n")
    },
    {
      phasePrefix: "decision_2",
      text: [
        "<answer>",
        "  <content>done</content>",
        "</answer>"
      ].join("\n")
    }
  ];

  const engine = new RuntimeSessionEngine({
    toolCatalog,
    decisionResolver,
    generateModelTurn: async (phase, messages) => {
      calls.push({ phase, messages: structuredClone(messages) });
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
    buildDecisionStagePrompt: () => "",
    decisionStages: {
      initialStage: "initial",
      definitions: {
        initial: {
          name: "initial",
          allowedKinds: ["answer", "ask_user", "plan", "tool_calls"],
          instructions: [],
          xml: { requireSingleRoot: true, allowMixedText: false },
          transitions: { afterPlanStage: "after_plan", afterToolResultsStage: "after_tool_results" }
        },
        after_plan: {
          name: "after_plan",
          allowedKinds: ["answer", "ask_user", "tool_calls"],
          instructions: [],
          xml: { requireSingleRoot: true, allowMixedText: false },
          transitions: { afterPlanStage: "after_plan", afterToolResultsStage: "after_tool_results" }
        },
        after_tool_results: {
          name: "after_tool_results",
          allowedKinds: ["answer", "ask_user", "tool_calls"],
          instructions: [],
          xml: { requireSingleRoot: true, allowMixedText: false },
          transitions: { afterPlanStage: "after_plan", afterToolResultsStage: "after_tool_results" }
        }
      }
    }
  });

  const result = await engine.run({
    userInput: "reveal then answer",
    systemPrompt: "",
    options: {
      projectRoot,
      xmlRuntime: {
        progressiveDisclosure: {
          enabled: true,
          mode: "search_only",
          alwaysVisibleTools: [searchToolName],
          searchTool: { enabled: true, name: searchToolName },
          visibleToolsContext: { enabled: true, maxTools: 8, maxSkillTokens: 1200 }
        }
      }
    }
  });

  assert.equal(result.mode, "tool");
  assert.equal(result.answer, "done");

  const secondCall = calls.find((call) => String(call.phase).startsWith("decision_2"));
  assert.ok(secondCall);
  const systemMessages = (Array.isArray(secondCall.messages) ? secondCall.messages : [])
    .filter((msg) => msg?.role === "system")
    .map((msg) => String(msg.content ?? ""));
  assert.ok(systemMessages.some((content) => content.includes("# Visible Tools")));
  assert.ok(systemMessages.some((content) => content.includes(revealedToolName)));
});
