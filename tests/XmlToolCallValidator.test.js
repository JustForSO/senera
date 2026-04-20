import assert from "node:assert/strict";

import { XmlToolCallValidator } from "../src/index.js";
import { asArray, parseXmlRoot } from "./helpers/XmlTestUtils.js";

const projectRoot = process.cwd();
const echoTool = {
  name: "text.echo",
  inputSchema: {
    type: "object",
    properties: {
      text: {
        type: "string",
        minLength: 1
      }
    },
    required: ["text"],
    additionalProperties: false
  }
};
const toolCatalog = {
  list() {
    return [{ name: echoTool.name }];
  },
  get(name) {
    if (name !== echoTool.name) {
      throw new Error(`Unknown tool "${name}".`);
    }
    return echoTool;
  }
};

async function runCase(name, fn) {
  try {
    await fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    throw error;
  }
}

await runCase("continues structured repair when a repair turn drops out of xml mode", async () => {
  const validator = new XmlToolCallValidator({
    projectRoot,
    toolCatalog
  });
  const repairCalls = [];
  const repairResponses = [
    {
      text: "这次先不输出 XML。"
    },
    {
      text: [
        "<tool_calls>",
        "  <tool_call tool=\"text.echo\" id=\"call_echo01\">",
        "    <arguments>",
        "      <text>hello</text>",
        "    </arguments>",
        "  </tool_call>",
        "</tool_calls>"
      ].join("\n")
    }
  ];

  const decision = await validator.resolveDecision({
    decisionTurn: {
      text: [
        "<tool_calls>",
        "  <tool_call tool=\"text.echo\">",
        "    <arguments>",
        "    </arguments>",
        "  </tool_call>",
        "</tool_calls>"
      ].join("\n")
    },
    baseMessages: [
      {
        role: "user",
        content: "test"
      }
    ],
    modelTurns: [],
    usedToolCallIds: new Set(),
    maxRepairAttempts: 2,
    async generateModelTurn(phase, messages) {
      repairCalls.push({
        phase,
        lastUserMessage: messages.at(-1)?.content ?? ""
      });
      return repairResponses.shift();
    }
  });

  assert.equal(decision.mode, "tool");
  assert.equal(decision.protocol.kind, "xml");
  assert.ok(decision.protocol.payload.includes("<tool_calls>"));
  assert.equal(decision.toolCalls[0]?.tool, "text.echo");
  assert.equal(decision.toolCalls[0]?.callId, "call_echo01");
  assert.equal(repairCalls.length, 2);
  assert.equal(repairCalls[0]?.phase, "repair_1");
  assert.equal(repairCalls[1]?.phase, "repair_2");

  const firstDiagnostic = parseXmlRoot(repairCalls[0]?.lastUserMessage ?? "", "diagnostic", {
    projectRoot
  });
  assert.equal(firstDiagnostic.expected_output?.stage, "initial");
  assert.equal(firstDiagnostic.expected_output?.xml_only, "true");
  assert.equal(asArray(firstDiagnostic.expected_output?.allowed_modes?.item)[0], "tool_calls");
  assert.equal(firstDiagnostic.tool_signatures?.tool?.["@_name"], "text.echo");
  assert.match(firstDiagnostic.tool_signatures?.tool?.input_type_signature ?? "", /type Input =/);

  const secondDiagnostic = parseXmlRoot(repairCalls[1]?.lastUserMessage ?? "", "diagnostic", {
    projectRoot
  });
  const issues = asArray(secondDiagnostic.issues?.issue);
  assert.equal(secondDiagnostic.expected_output?.stage, "initial");
  assert.equal(secondDiagnostic.expected_output?.xml_only, "true");
  assert.equal(asArray(secondDiagnostic.expected_output?.allowed_modes?.item)[0], "tool_calls");
  assert.deepEqual(asArray(secondDiagnostic.expected_output?.protocol_kinds?.item), ["xml"]);
  assert.ok(issues.some((issue) => String(issue?.message ?? "").includes("No supported XML decision root")));
});

await runCase("accepts answer xml as a first-class decision mode through the mode registry", async () => {
  const validator = new XmlToolCallValidator({
    projectRoot,
    toolCatalog
  });

  const decision = await validator.resolveDecision({
    decisionTurn: {
      text: [
        "<answer>",
        "  <content>直接回答。</content>",
        "</answer>"
      ].join("\n")
    },
    baseMessages: [
      {
        role: "user",
        content: "test"
      }
    ],
    modelTurns: [],
    usedToolCallIds: new Set(),
    decisionStage: "after_tool_results",
    maxRepairAttempts: 0,
    async generateModelTurn() {
      throw new Error("No repair turn should be required.");
    }
  });

  assert.equal(decision.mode, "answer");
  assert.equal(decision.outputKind, "answer");
  assert.equal(decision.answer, "直接回答。");
  assert.equal(decision.protocol.kind, "xml");
  assert.ok(decision.protocol.payload.includes("<answer>"));
});

await runCase("rejects multiple top-level xml roots in one decision turn and repairs to a single root", async () => {
  const validator = new XmlToolCallValidator({
    projectRoot,
    toolCatalog
  });
  const repairCalls = [];

  const decision = await validator.resolveDecision({
    decisionTurn: {
      text: [
        "<plan>",
        "  <summary>Plan first.</summary>",
        "  <completion_criteria>Proceed with one valid runtime XML root.</completion_criteria>",
        "</plan>",
        "<tool_calls>",
        "  <tool_call tool=\"text.echo\" id=\"call_echo01\">",
        "    <arguments><text>hello</text></arguments>",
        "  </tool_call>",
        "</tool_calls>"
      ].join("\n")
    },
    baseMessages: [
      {
        role: "user",
        content: "test"
      }
    ],
    modelTurns: [],
    usedToolCallIds: new Set(),
    decisionStage: "initial",
    maxRepairAttempts: 1,
    async generateModelTurn(phase, messages) {
      repairCalls.push({
        phase,
        lastUserMessage: messages.at(-1)?.content ?? ""
      });
      return {
        text: [
          "<tool_calls>",
          "  <tool_call tool=\"text.echo\" id=\"call_echo01\">",
          "    <arguments><text>hello</text></arguments>",
          "  </tool_call>",
          "</tool_calls>"
        ].join("\n")
      };
    }
  });

  assert.equal(decision.mode, "tool");
  assert.equal(decision.toolCalls[0]?.callId, "call_echo01");
  assert.equal(repairCalls.length, 1);
  const diagnostic = parseXmlRoot(repairCalls[0]?.lastUserMessage ?? "", "diagnostic", {
    projectRoot
  });
  const issues = asArray(diagnostic.issues?.issue);
  assert.equal(diagnostic.expected_output?.stage, "initial");
  assert.equal(asArray(diagnostic.expected_output?.allowed_modes?.item).length, 4);
  assert.ok(issues.some((issue) => String(issue?.message ?? "").includes("exactly one XML root")));
});

await runCase("rejects planning xml during after_plan stage and repairs into an allowed output", async () => {
  const validator = new XmlToolCallValidator({
    projectRoot,
    toolCatalog
  });
  const repairCalls = [];

  const decision = await validator.resolveDecision({
    decisionTurn: {
      text: [
        "<plan>",
        "  <summary>Repeat the plan.</summary>",
        "  <completion_criteria>Advance to an allowed non-plan mode.</completion_criteria>",
        "</plan>"
      ].join("\n")
    },
    baseMessages: [
      {
        role: "user",
        content: "test"
      }
    ],
    modelTurns: [],
    usedToolCallIds: new Set(),
    decisionStage: "after_plan",
    maxRepairAttempts: 1,
    async generateModelTurn(phase, messages) {
      repairCalls.push({
        phase,
        lastUserMessage: messages.at(-1)?.content ?? ""
      });
      return {
        text: [
          "<tool_calls>",
          "  <tool_call tool=\"text.echo\" id=\"call_echo02\">",
          "    <arguments><text>hello</text></arguments>",
          "  </tool_call>",
          "</tool_calls>"
        ].join("\n")
      };
    }
  });

  assert.equal(decision.mode, "tool");
  assert.equal(decision.toolCalls[0]?.callId, "call_echo02");
  const diagnostic = parseXmlRoot(repairCalls[0]?.lastUserMessage ?? "", "diagnostic", {
    projectRoot
  });
  const issues = asArray(diagnostic.issues?.issue);
  assert.equal(diagnostic.expected_output?.stage, "after_plan");
  assert.deepEqual(asArray(diagnostic.expected_output?.allowed_modes?.item), ["answer", "ask_user", "tool_calls"]);
  assert.ok(issues.some((issue) => String(issue?.message ?? "").includes("not allowed in stage \"after_plan\"")));
});

await runCase("accepts ask-user xml as a first-class decision mode when clarification is required", async () => {
  const validator = new XmlToolCallValidator({
    projectRoot,
    toolCatalog
  });

  const decision = await validator.resolveDecision({
    decisionTurn: {
      text: [
        "<ask_user>",
        "  <question>Which bank should I use?</question>",
        "  <reason>The next tool call requires bankId.</reason>",
        "  <missing_inputs><item>bankId</item></missing_inputs>",
        "  <options><item>project</item><item>scratch</item></options>",
        "  <answer_format>Reply with one bank id.</answer_format>",
        "</ask_user>"
      ].join("\n")
    },
    baseMessages: [
      {
        role: "user",
        content: "test"
      }
    ],
    modelTurns: [],
    usedToolCallIds: new Set(),
    decisionStage: "after_plan",
    maxRepairAttempts: 0,
    async generateModelTurn() {
      throw new Error("No repair turn should be required.");
    }
  });

  assert.equal(decision.mode, "ask_user");
  assert.equal(decision.askUser?.question, "Which bank should I use?");
  assert.deepEqual(decision.askUser?.missingInputs, ["bankId"]);
  assert.deepEqual(decision.askUser?.options, ["project", "scratch"]);
});

await runCase("rejects bare plain text and repairs into an answer xml block", async () => {
  const validator = new XmlToolCallValidator({
    projectRoot,
    toolCatalog
  });
  const repairCalls = [];

  const decision = await validator.resolveDecision({
    decisionTurn: {
      text: "这次先直接回答。"
    },
    baseMessages: [
      {
        role: "user",
        content: "test"
      }
    ],
    modelTurns: [],
    usedToolCallIds: new Set(),
    decisionStage: "after_plan",
    maxRepairAttempts: 1,
    async generateModelTurn(phase, messages) {
      repairCalls.push({
        phase,
        lastUserMessage: messages.at(-1)?.content ?? ""
      });
      return {
        text: [
          "<answer>",
          "  <content>这次先直接回答。</content>",
          "</answer>"
        ].join("\n")
      };
    }
  });

  assert.equal(decision.mode, "answer");
  assert.equal(decision.answer, "这次先直接回答。");
  assert.equal(repairCalls.length, 1);

  const diagnostic = parseXmlRoot(repairCalls[0]?.lastUserMessage ?? "", "diagnostic", {
    projectRoot
  });
  const issues = asArray(diagnostic.issues?.issue);

  assert.equal(diagnostic.expected_output?.stage, "after_plan");
  assert.deepEqual(asArray(diagnostic.expected_output?.allowed_modes?.item), ["answer", "ask_user", "tool_calls"]);
  assert.deepEqual(asArray(diagnostic.expected_output?.protocol_kinds?.item), ["xml"]);
  assert.ok(issues.some((issue) => String(issue?.message ?? "").includes("No supported XML decision root")));
});
