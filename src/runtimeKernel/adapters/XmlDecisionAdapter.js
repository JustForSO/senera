import { create } from "xmlbuilder2";
import { SaxesParser } from "saxes";

import {
  getRuntimeDecisionXmlRootName,
  RUNTIME_DECISION_XML_ROOT_NAMES
} from "../contracts/RuntimeDecisionMode.js";
import { TOOL_CALLS_ROOT_ELEMENT_NAME } from "../../xmlBaseline/XmlBaselineConstants.js";

const ASK_USER_ROOT_ELEMENT_NAME = getRuntimeDecisionXmlRootName("ask_user") ?? "ask_user";
const ANSWER_ROOT_ELEMENT_NAME = getRuntimeDecisionXmlRootName("answer") ?? "answer";
const PLAN_ROOT_ELEMENT_NAME = getRuntimeDecisionXmlRootName("plan") ?? "plan";
const RUNTIME_XML_ROOT_NAMES = RUNTIME_DECISION_XML_ROOT_NAMES;

export function extractAnswerXmlCandidate(text) {
  return extractXmlEnvelopeCandidate(text, ANSWER_ROOT_ELEMENT_NAME);
}

export function extractToolXmlCandidate(text) {
  return extractXmlEnvelopeCandidate(text, TOOL_CALLS_ROOT_ELEMENT_NAME);
}

export function extractPlanXmlCandidate(text) {
  return extractXmlEnvelopeCandidate(text, PLAN_ROOT_ELEMENT_NAME);
}

export function extractAskUserXmlCandidate(text) {
  return extractXmlEnvelopeCandidate(text, ASK_USER_ROOT_ELEMENT_NAME);
}

export function extractRuntimeXmlCandidate(text) {
  return inspectRuntimeXmlResponse(text).roots[0] ?? null;
}

export function inspectRuntimeXmlResponse(text) {
  const content = normalizeCandidateContent(text);
  if (!content) {
    return {
      content: "",
      roots: [],
      textSegments: [],
      hasMixedText: false
    };
  }

  const roots = [];
  let searchOffset = 0;

  while (searchOffset < content.length) {
    const nextRoot = findNextRuntimeRoot(content, searchOffset);
    if (!nextRoot) {
      break;
    }

    roots.push(nextRoot);
    searchOffset = Math.max(nextRoot.endIndex, nextRoot.index + 1);
  }

  const textSegments = collectInterleavedTextSegments(content, roots);
  return {
    content,
    roots,
    textSegments,
    hasMixedText: textSegments.length > 0
  };
}

export function buildAnswerDecisionEnvelopeXml(decision = {}) {
  const root = create().ele(ANSWER_ROOT_ELEMENT_NAME);
  root.ele("content").txt(String(decision.answer ?? "")).up();
  return root.end({ prettyPrint: true, headless: true });
}

export function buildPlanDecisionEnvelopeXml(decision = {}) {
  const plan = decision.plan ?? {};
  const root = create().ele(PLAN_ROOT_ELEMENT_NAME);

  if (typeof plan.summary === "string" && plan.summary.length > 0) {
    root.ele("summary").txt(plan.summary).up();
  }

  const steps = root.ele("steps");
  for (const step of Array.isArray(plan.steps) ? plan.steps : []) {
    steps.ele("item").txt(String(step)).up();
  }
  steps.up();

  const candidateTools = root.ele("candidate_tools");
  for (const toolName of Array.isArray(plan.candidateTools) ? plan.candidateTools : []) {
    candidateTools.ele("item").txt(String(toolName)).up();
  }
  candidateTools.up();

  if (typeof plan.completionCriteria === "string" && plan.completionCriteria.length > 0) {
    root.ele("completion_criteria").txt(plan.completionCriteria).up();
  }

  return root.end({ prettyPrint: true, headless: true });
}

export function buildAskUserDecisionEnvelopeXml(decision = {}) {
  const askUser = decision.askUser ?? decision.ask_user ?? {};
  const root = create().ele(ASK_USER_ROOT_ELEMENT_NAME);

  if (typeof askUser.question === "string" && askUser.question.length > 0) {
    root.ele("question").txt(askUser.question).up();
  }

  if (typeof askUser.reason === "string" && askUser.reason.length > 0) {
    root.ele("reason").txt(askUser.reason).up();
  }

  const missingInputs = root.ele("missing_inputs");
  for (const inputName of Array.isArray(askUser.missingInputs ?? askUser.missing_inputs) ? (askUser.missingInputs ?? askUser.missing_inputs) : []) {
    missingInputs.ele("item").txt(String(inputName)).up();
  }
  missingInputs.up();

  const options = root.ele("options");
  for (const option of Array.isArray(askUser.options) ? askUser.options : []) {
    options.ele("item").txt(String(option)).up();
  }
  options.up();

  if (typeof askUser.answerFormat === "string" && askUser.answerFormat.length > 0) {
    root.ele("answer_format").txt(askUser.answerFormat).up();
  }

  return root.end({ prettyPrint: true, headless: true });
}

export function buildToolDecisionEnvelopeXml(decision = {}) {
  const root = create().ele(TOOL_CALLS_ROOT_ELEMENT_NAME);

  for (const toolCall of Array.isArray(decision.toolCalls) ? decision.toolCalls : []) {
    const toolCallElement = root.ele("tool_call", {
      tool: String(toolCall.tool ?? ""),
      id: String(toolCall.callId ?? "")
    });
    appendValue(toolCallElement.ele("arguments"), toolCall.input ?? {});
    toolCallElement.up();
  }

  return root.end({ prettyPrint: true, headless: true });
}

function extractXmlEnvelopeCandidate(text, rootElementName) {
  const content = normalizeCandidateContent(text);
  if (!content) {
    return null;
  }

  return extractXmlEnvelope(content, rootElementName)?.payload ?? null;
}

function normalizeCandidateContent(text) {
  if (typeof text !== "string") {
    return null;
  }

  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return null;
  }

  if (trimmed.startsWith("```")) {
    const lines = trimmed.split("\n");
    if (lines.length >= 2 && lines.at(-1)?.trim() === "```") {
      return lines.slice(1, -1).join("\n").trim();
    }
  }

  return trimmed;
}

function extractXmlEnvelope(content, rootElementName) {
  let searchOffset = 0;

  while (searchOffset < content.length) {
    const start = content.indexOf(`<${rootElementName}`, searchOffset);
    if (start < 0) {
      return null;
    }

    const candidate = readBalancedRootEnvelope(content.slice(start), rootElementName);
    if (candidate) {
      return {
        index: start,
        payload: candidate.payload
      };
    }

    searchOffset = start + rootElementName.length + 1;
  }

  return null;
}

function findNextRuntimeRoot(content, searchOffset) {
  const candidates = RUNTIME_XML_ROOT_NAMES
    .map((rootName) => {
      const start = content.indexOf(`<${rootName}`, searchOffset);
      if (start < 0) {
        return null;
      }

      const envelope = readBalancedRootEnvelope(content.slice(start), rootName);
      if (!envelope) {
        return null;
      }

      return {
        kind: rootName,
        payload: envelope.payload,
        index: start,
        endIndex: start + envelope.length
      };
    })
    .filter(Boolean)
    .sort((left, right) => left.index - right.index);

  return candidates[0] ?? null;
}

function collectInterleavedTextSegments(content, roots) {
  const segments = [];
  let cursor = 0;

  for (const root of roots) {
    const rawText = content.slice(cursor, root.index);
    const normalizedText = rawText.trim();
    if (normalizedText.length > 0) {
      segments.push({
        index: segments.length,
        start: cursor,
        end: root.index,
        text: normalizedText
      });
    }
    cursor = root.endIndex;
  }

  const trailingText = content.slice(cursor).trim();
  if (trailingText.length > 0) {
    segments.push({
      index: segments.length,
      start: cursor,
      end: content.length,
      text: trailingText
    });
  }

  return segments;
}

function readBalancedRootEnvelope(fragment, rootElementName) {
  const parser = new SaxesParser({
    xmlns: false,
    position: true,
    fragment: true
  });
  let rootOpened = false;
  let depth = 0;
  let endPosition = -1;
  let failed = false;

  parser.on("opentag", (tag) => {
    if (!rootOpened) {
      if (tag.name !== rootElementName) {
        failed = true;
        return;
      }
      rootOpened = true;
    }

    depth += 1;
  });

  parser.on("closetag", (tag) => {
    if (!rootOpened || failed) {
      return;
    }

    depth -= 1;
    if (depth === 0 && tag.name === rootElementName && endPosition < 0) {
      endPosition = parser.position;
    }
  });

  parser.on("error", () => {
    failed = true;
  });

  try {
    parser.write(fragment).close();
  } catch {
    failed = true;
  }

  if (endPosition > 0) {
    const payload = fragment.slice(0, endPosition).trim();
    return {
      payload,
      length: endPosition
    };
  }

  if (failed && fragment.startsWith(`<${rootElementName}`)) {
    const payload = fragment.trim();
    return {
      payload,
      length: fragment.length
    };
  }

  return null;
}

function appendValue(parent, value) {
  if (value === null || value === undefined) {
    parent.up();
    return;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      const itemElement = parent.ele("item");
      appendNodeValue(itemElement, item);
      itemElement.up();
    }
    parent.up();
    return;
  }

  if (typeof value !== "object") {
    parent.txt(String(value)).up();
    return;
  }

  for (const [key, childValue] of Object.entries(value)) {
    const child = parent.ele(key);
    appendNodeValue(child, childValue);
    child.up();
  }
  parent.up();
}

function appendNodeValue(parent, value) {
  if (value === null || value === undefined) {
    return;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      const itemElement = parent.ele("item");
      appendNodeValue(itemElement, item);
      itemElement.up();
    }
    return;
  }

  if (typeof value === "object") {
    for (const [key, childValue] of Object.entries(value)) {
      const child = parent.ele(key);
      appendNodeValue(child, childValue);
      child.up();
    }
    return;
  }

  parent.txt(String(value));
}
