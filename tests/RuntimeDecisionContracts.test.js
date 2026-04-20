import assert from "node:assert/strict";

import {
  buildAnswerDecisionEnvelopeXml,
  buildAskUserDecisionEnvelopeXml,
  buildPlanDecisionEnvelopeXml,
  buildToolDecisionEnvelopeXml,
  createAnswerDecisionEnvelope,
  createAskUserDecisionEnvelope,
  createPlanDecisionEnvelope,
  createRuntimeToolCall,
  createToolDecisionEnvelope,
  extractAnswerXmlCandidate,
  extractAskUserXmlCandidate,
  extractPlanXmlCandidate,
  inspectRuntimeXmlResponse,
  extractRuntimeXmlCandidate,
  extractToolXmlCandidate,
  isAskUserDecisionEnvelope,
  isPlanDecisionEnvelope,
  isAnswerDecisionEnvelope,
  isToolDecisionEnvelope,
  parseXmlDocument
} from "../src/index.js";

async function runCase(name, fn) {
  try {
    await fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    throw error;
  }
}

await runCase("normalizes answer and tool decision envelopes as internal runtime contracts", async () => {
  const answer = createAnswerDecisionEnvelope({
    answer: "done"
  });
  const plan = createPlanDecisionEnvelope({
    plan: {
      summary: "Inspect, call the tool, then answer.",
      steps: ["Inspect the scene.", "Call the lookup tool."],
      candidateTools: ["scene.select_objects"]
    }
  });
  const askUser = createAskUserDecisionEnvelope({
    askUser: {
      question: "Which memory bank should I use?",
      missingInputs: ["bankId"],
      options: ["project", "scratch"]
    }
  });
  const tool = createToolDecisionEnvelope({
    toolCalls: [
      createRuntimeToolCall({
        tool: "memory.write_entry",
        callId: "call_memory01",
        input: {
          bankId: "project",
          title: "Protocol",
          summary: "Structured runtime contract."
        }
      })
    ]
  });

  assert.equal(isAnswerDecisionEnvelope(answer), true);
  assert.equal(isAskUserDecisionEnvelope(askUser), true);
  assert.equal(isPlanDecisionEnvelope(plan), true);
  assert.equal(isToolDecisionEnvelope(tool), true);
  assert.equal(answer.outputKind, "answer");
  assert.equal(askUser.outputKind, "ask_user");
  assert.equal(plan.outputKind, "plan");
  assert.equal(tool.outputKind, "tool_calls");
  assert.equal(tool.protocol.kind, "xml");
  assert.equal(tool.toolCalls[0]?.callId, "call_memory01");
});

await runCase("renders answer decision envelopes back into canonical xml and extracts mixed answer candidates", async () => {
  const decision = createAnswerDecisionEnvelope({
    answer: "Structured final reply."
  });
  const xml = buildAnswerDecisionEnvelopeXml(decision);
  const mixed = [
    "I can answer now.",
    "```xml",
    xml,
    "```"
  ].join("\n");

  const extracted = extractAnswerXmlCandidate(mixed);
  const parsed = parseXmlDocument(xml);

  assert.equal(typeof extracted, "string");
  assert.ok(extracted?.includes("<answer>"));
  assert.equal(parsed.ok, true);
  if (!parsed.ok) {
    throw new Error("Expected rendered answer XML to parse successfully.");
  }
  assert.equal(parsed.value.document.answer?.content, "Structured final reply.");
});

await runCase("renders ask-user decision envelopes back into canonical xml and extracts mixed ask-user candidates", async () => {
  const decision = createAskUserDecisionEnvelope({
    askUser: {
      question: "Which memory bank should I use?",
      reason: "The next tool call requires bankId.",
      missingInputs: ["bankId"],
      options: ["project", "scratch"],
      answerFormat: "Reply with one bank id."
    }
  });
  const xml = buildAskUserDecisionEnvelopeXml(decision);
  const mixed = [
    "I need one clarification.",
    "```xml",
    xml,
    "```"
  ].join("\n");

  const extracted = extractAskUserXmlCandidate(mixed);
  const parsed = parseXmlDocument(xml);

  assert.equal(typeof extracted, "string");
  assert.ok(extracted?.includes("<ask_user>"));
  assert.equal(parsed.ok, true);
  if (!parsed.ok) {
    throw new Error("Expected rendered ask-user XML to parse successfully.");
  }
  assert.equal(parsed.value.document.ask_user?.question, "Which memory bank should I use?");
  assert.equal(parsed.value.document.ask_user?.missing_inputs?.item, "bankId");
});

await runCase("renders tool decision envelopes back into canonical xml and extracts mixed xml candidates", async () => {
  const decision = createToolDecisionEnvelope({
    toolCalls: [
      {
        tool: "scene.select_objects",
        callId: "call_scene01",
        input: {
          mode: "offset",
          anchorRef: "Ref#Power",
          direction: "Right",
          distance: 40
        }
      }
    ]
  });
  const xml = buildToolDecisionEnvelopeXml(decision);
  const mixed = [
    "I will call a tool now.",
    "```xml",
    xml,
    "```"
  ].join("\n");

  const extracted = extractToolXmlCandidate(mixed);
  const parsed = parseXmlDocument(xml);

  assert.equal(typeof extracted, "string");
  assert.ok(extracted?.includes("<tool_calls>"));
  assert.equal(parsed.ok, true);
  if (!parsed.ok) {
    throw new Error("Expected rendered decision XML to parse successfully.");
  }
  const toolCall = parsed.value.document.tool_calls?.tool_call;
  assert.equal(toolCall?.["@_tool"], "scene.select_objects");
  assert.equal(toolCall?.arguments?.anchorRef, "Ref#Power");
  assert.equal(toolCall?.arguments?.distance, "40");
});

await runCase("renders plan decision envelopes back into canonical xml and extracts mixed plan candidates", async () => {
  const decision = createPlanDecisionEnvelope({
    plan: {
      summary: "Inspect before acting.",
      steps: [
        "Review the current scene context.",
        "Call the most direct tool."
      ],
      candidateTools: ["scene.select_objects"],
      completionCriteria: "The user receives the requested answer."
    }
  });
  const xml = buildPlanDecisionEnvelopeXml(decision);
  const mixed = [
    "I will plan first.",
    "```xml",
    xml,
    "```"
  ].join("\n");

  const extracted = extractPlanXmlCandidate(mixed);
  const parsed = parseXmlDocument(xml);

  assert.equal(typeof extracted, "string");
  assert.ok(extracted?.includes("<plan>"));
  assert.equal(parsed.ok, true);
  if (!parsed.ok) {
    throw new Error("Expected rendered plan XML to parse successfully.");
  }
  assert.equal(parsed.value.document.plan?.summary, "Inspect before acting.");
  assert.equal(parsed.value.document.plan?.candidate_tools?.item, "scene.select_objects");
});

await runCase("extracts the first balanced xml envelope from mixed prose without truncating nested tags", async () => {
  const mixed = [
    "I will reason briefly before acting.",
    "<tool_calls>",
    "  <tool_call tool=\"text.echo\" id=\"call_echo01\">",
    "    <arguments>",
    "      <payload>",
    "        <note>nested structure</note>",
    "      </payload>",
    "      <style>identity</style>",
    "    </arguments>",
    "  </tool_call>",
    "</tool_calls>",
    "Trailing prose that should stay outside the extracted XML."
  ].join("\n");

  const extracted = extractRuntimeXmlCandidate(mixed);

  assert.equal(extracted?.kind, "tool_calls");
  assert.ok(extracted?.payload.endsWith("</tool_calls>"));
  assert.ok(!extracted?.payload.includes("Trailing prose"));
});

await runCase("inspects multiple runtime xml roots and mixed prose segments without silently discarding them", async () => {
  const inspected = inspectRuntimeXmlResponse([
    "Leading note.",
    "<plan><summary>Plan first.</summary></plan>",
    "Then act.",
    "<tool_calls><tool_call tool=\"text.echo\" id=\"call_echo01\"><arguments><text>hello</text></arguments></tool_call></tool_calls>"
  ].join("\n"));

  assert.equal(inspected.roots.length, 2);
  assert.equal(inspected.roots[0]?.kind, "plan");
  assert.equal(inspected.roots[1]?.kind, "tool_calls");
  assert.equal(inspected.hasMixedText, true);
  assert.ok(inspected.textSegments.some((segment) => segment.text.includes("Leading note.")));
  assert.ok(inspected.textSegments.some((segment) => segment.text.includes("Then act.")));
});
