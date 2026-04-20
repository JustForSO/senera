import { create } from "xmlbuilder2";

import { getDefaultRepairHintMarkdown } from "../prompts/index.js";
import { markdownToPlainText } from "../shared/Markdown.js";
import { REPAIR_DIAGNOSTIC_ROOT_NAME } from "./XmlBaselineConstants.js";

export function buildRepairXml(input, options = {}) {
  const repairHint = markdownToPlainText(
    input.repairHintMarkdown ?? getDefaultRepairHintMarkdown(options)
  );
  const root = create().ele(REPAIR_DIAGNOSTIC_ROOT_NAME);

  root.ele("summary").txt(input.summary).up();
  appendExpectedOutput(root, input.expectedOutput);

  const issuesElement = root.ele("issues");
  for (const issue of input.issues) {
    if (issue.phase === "xml_syntax") {
      issuesElement
        .ele("issue", {
          phase: issue.phase,
          code: issue.code,
          line: issue.line ?? "",
          column: issue.column ?? ""
        })
        .ele("message")
        .txt(issue.message)
        .up()
        .up();
      continue;
    }

    issuesElement
      .ele("issue", {
        phase: issue.phase,
        keyword: issue.keyword,
        path: issue.pointer || "/",
        line: issue.line ?? "",
        column: issue.column ?? "",
        json_line: issue.jsonLine ?? "",
        json_column: issue.jsonColumn ?? ""
      })
      .ele("message")
      .txt(issue.message)
      .up()
      .up();
  }

  appendToolReferences(root, input.toolReferences);
  root.ele("repair_hint").txt(repairHint).up();
  return root.end({ prettyPrint: true, headless: true });
}

function appendExpectedOutput(root, expectedOutput) {
  if (!expectedOutput || typeof expectedOutput !== "object") {
    return;
  }

  const element = root.ele("expected_output");
  element.ele("stage").txt(String(expectedOutput.stageName ?? "decision")).up();

  const allowedModesElement = element.ele("allowed_modes");
  for (const kind of Array.isArray(expectedOutput.allowedKinds) ? expectedOutput.allowedKinds : []) {
    allowedModesElement.ele("item").txt(String(kind)).up();
  }
  allowedModesElement.up();

  const protocolKindsElement = element.ele("protocol_kinds");
  for (const protocolKind of Array.isArray(expectedOutput.protocolKinds) ? expectedOutput.protocolKinds : []) {
    protocolKindsElement.ele("item").txt(String(protocolKind)).up();
  }
  protocolKindsElement.up();

  element.ele("xml_only").txt(String(expectedOutput.xmlOnly === true)).up();
  element.ele("single_root_required").txt(String(expectedOutput.requireSingleRoot !== false)).up();
  element.ele("mixed_text_allowed").txt(String(expectedOutput.allowMixedText === true)).up();
  element.up();
}

function appendToolReferences(root, toolReferences) {
  const references = Array.isArray(toolReferences) ? toolReferences.filter(Boolean) : [];
  if (references.length === 0) {
    return;
  }

  const toolsElement = root.ele("tool_signatures");
  for (const tool of references) {
    const toolElement = toolsElement.ele("tool", {
      name: String(tool.name ?? ""),
      title: String(tool.title ?? tool.name ?? "")
    });

    if (typeof tool.description === "string" && tool.description.length > 0) {
      toolElement.ele("description").txt(tool.description).up();
    }

    if (typeof tool.inputTypeSummary === "string" && tool.inputTypeSummary.length > 0) {
      toolElement.ele("input_type_summary").txt(tool.inputTypeSummary).up();
    }

    if (typeof tool.inputTypeSignature === "string" && tool.inputTypeSignature.length > 0) {
      toolElement.ele("input_type_signature").txt(tool.inputTypeSignature).up();
    }

    const requiredInputsElement = toolElement.ele("required_inputs");
    for (const inputName of Array.isArray(tool.requiredInputs) ? tool.requiredInputs : []) {
      requiredInputsElement.ele("item").txt(String(inputName)).up();
    }
    requiredInputsElement.up();

    const optionalInputsElement = toolElement.ele("optional_inputs");
    for (const inputName of Array.isArray(tool.optionalInputs) ? tool.optionalInputs : []) {
      optionalInputsElement.ele("item").txt(String(inputName)).up();
    }
    optionalInputsElement.up();

    toolElement.up();
  }
  toolsElement.up();
}
