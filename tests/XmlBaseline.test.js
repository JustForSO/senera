import assert from "node:assert/strict";
import { z } from "zod";

import {
  buildRepairXml,
  buildToolResultsXml,
  extractToolCallBlock,
  normalizeXmlNode,
  parseXmlDocument,
  validateNormalizedXml
} from "../src/index.js";

const drawingArgsSchema = z.object({
  prompt: z.string().min(1),
  steps: z.number().int().min(1).max(100),
  guidance: z.number().min(1).max(20),
  tags: z.array(z.string()).min(1),
  advanced: z.object({
    upscale: z.boolean(),
    sampler: z.enum(["ddim", "euler"])
  })
});

function runCase(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    throw error;
  }
}

runCase("parses valid tool call XML and validates typed arguments", () => {
  const xml = `
    <tool_calls>
      <tool_call tool="drawing.generate" id="call_draw01">
        <arguments>
          <prompt>1girl</prompt>
          <steps>30</steps>
          <guidance>7.5</guidance>
          <tags>
            <item>portrait</item>
            <item>soft-light</item>
          </tags>
          <advanced>
            <upscale>true</upscale>
            <sampler>euler</sampler>
          </advanced>
        </arguments>
      </tool_call>
    </tool_calls>
  `;

  const parsed = parseXmlDocument(xml);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) {
    throw new Error("Expected valid XML.");
  }

  const block = extractToolCallBlock(parsed.value.document);
  assert.equal(block.toolCalls.length, 1);
  assert.equal(block.toolCalls[0].tool, "drawing.generate");
  assert.equal(block.toolCalls[0].callId, "call_draw01");

  const normalized = normalizeXmlNode(
    block.toolCalls[0].argumentsNode,
    block.toolCalls[0].argumentsElementPath,
    parsed.value.locations
  );

  const validated = validateNormalizedXml(normalized.value, drawingArgsSchema, normalized.pointerMap);
  assert.equal(validated.ok, true);
  if (!validated.ok) {
    throw new Error("Expected schema validation success.");
  }

  assert.equal(validated.data.steps, 30);
  assert.equal(validated.data.guidance, 7.5);
  assert.deepEqual(validated.data.tags, ["portrait", "soft-light"]);
  assert.equal(validated.data.advanced.upscale, true);
  assert.match(validated.jsonSnapshot, /"steps": 30/);
});

runCase("reports XML syntax errors with line and column", () => {
  const xml = `
    <tool_calls>
      <tool_call tool="drawing.generate" id="call_draw02">
        <arguments>
          <prompt>1girl</prompt>
        </argumentz>
      </tool_call>
    </tool_calls>
  `;

  const parsed = parseXmlDocument(xml);
  assert.equal(parsed.ok, false);
  if (parsed.ok) {
    throw new Error("Expected XML syntax failure.");
  }

  assert.equal(parsed.issue.phase, "xml_syntax");
  assert.notEqual(parsed.issue.line, null);
  assert.notEqual(parsed.issue.column, null);

  const repairXml = buildRepairXml({
    summary: "The XML could not be parsed.",
    issues: [parsed.issue]
  });

  assert.match(repairXml, /<diagnostic>/);
  assert.match(repairXml, /xml_syntax/);
});

runCase("maps schema errors back to XML positions and emits repair XML", () => {
  const xml = `
    <tool_calls>
      <tool_call tool="drawing.generate" id="call_draw03">
        <arguments>
          <prompt></prompt>
          <steps>abc</steps>
          <guidance>7.5</guidance>
          <tags>
            <item>portrait</item>
          </tags>
          <advanced>
            <upscale>maybe</upscale>
            <sampler>foo</sampler>
          </advanced>
        </arguments>
      </tool_call>
    </tool_calls>
  `;

  const parsed = parseXmlDocument(xml);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) {
    throw new Error("Expected valid XML.");
  }

  const block = extractToolCallBlock(parsed.value.document);
  const normalized = normalizeXmlNode(
    block.toolCalls[0].argumentsNode,
    block.toolCalls[0].argumentsElementPath,
    parsed.value.locations
  );
  const validated = validateNormalizedXml(normalized.value, drawingArgsSchema, normalized.pointerMap);

  assert.equal(validated.ok, false);
  if (validated.ok) {
    throw new Error("Expected schema validation failure.");
  }

  assert.ok(validated.issues.length >= 3);
  assert.ok(validated.issues.some((issue) => issue.pointer === "/steps"));
  assert.ok(validated.issues.every((issue) => issue.line !== null));

  const repairXml = buildRepairXml({
    summary: "Rewrite the previous XML because the arguments did not match the schema.",
    issues: validated.issues,
    repairHintMarkdown: [
      "- Keep the same tool name.",
      "- Preserve the user's intent.",
      "- Only fix invalid fields."
    ].join("\n")
  });

  assert.match(repairXml, /path="\/steps"/);
  assert.match(repairXml, /schema_validation/);
  assert.match(repairXml, /Keep the same tool name\./);
});

runCase("builds tool_results XML with matching tool_call_id attributes", () => {
  const toolResultsXml = buildToolResultsXml([
    {
      toolCallId: "call_echo01",
      tool: "text.echo",
      status: "success",
      result: {
        summary: "Rendered text successfully.",
        outputs: {
          renderedText: "[echo] HELLO",
          style: "upper",
          length: 5
        }
      }
    }
  ]);

  assert.match(toolResultsXml, /<tool_results>/);
  assert.match(toolResultsXml, /tool_call_id="call_echo01"/);
  assert.match(toolResultsXml, /tool="text\.echo"/);
  assert.match(toolResultsXml, /status="success"/);
  assert.match(toolResultsXml, /<renderedText>\[echo\] HELLO<\/renderedText>/);
});

console.log("All XML baseline checks passed.");
