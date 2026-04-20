import { create } from "xmlbuilder2";

import {
  TOOL_NAME_ATTRIBUTE_NAME,
  TOOL_RESULT_ELEMENT_NAME,
  TOOL_RESULT_ID_ATTRIBUTE_NAME,
  TOOL_RESULT_STATUS_ATTRIBUTE_NAME,
  TOOL_RESULTS_ROOT_ELEMENT_NAME
} from "./XmlBaselineConstants.js";

export function buildToolResultsXml(toolResults) {
  const root = create().ele(TOOL_RESULTS_ROOT_ELEMENT_NAME);

  for (const toolResult of Array.isArray(toolResults) ? toolResults : []) {
    const resultElement = root.ele(TOOL_RESULT_ELEMENT_NAME);
    if (typeof toolResult?.toolCallId === "string" && toolResult.toolCallId.length > 0) {
      resultElement.att(TOOL_RESULT_ID_ATTRIBUTE_NAME, toolResult.toolCallId);
    }
    if (typeof toolResult?.tool === "string" && toolResult.tool.length > 0) {
      resultElement.att(TOOL_NAME_ATTRIBUTE_NAME, toolResult.tool);
    }
    if (typeof toolResult?.status === "string" && toolResult.status.length > 0) {
      resultElement.att(TOOL_RESULT_STATUS_ATTRIBUTE_NAME, toolResult.status);
    }

    appendObjectFields(resultElement, toolResult?.result ?? {});
    resultElement.up();
  }

  return root.end({ prettyPrint: true, headless: true });
}

function appendObjectFields(parent, value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    appendValueElement(parent, "value", value);
    return;
  }

  for (const [key, childValue] of Object.entries(value)) {
    appendValueElement(parent, key, childValue);
  }
}

function appendValueElement(parent, key, value) {
  if (value === undefined) {
    return;
  }

  if (value === null) {
    parent.ele(key).up();
    return;
  }

  if (Array.isArray(value)) {
    const arrayElement = parent.ele(key);
    for (const item of value) {
      appendArrayItem(arrayElement, item);
    }
    arrayElement.up();
    return;
  }

  if (typeof value === "object") {
    const objectElement = parent.ele(key);
    for (const [childKey, childValue] of Object.entries(value)) {
      appendValueElement(objectElement, childKey, childValue);
    }
    objectElement.up();
    return;
  }

  parent.ele(key).txt(String(value)).up();
}

function appendArrayItem(parent, value) {
  if (value === undefined) {
    return;
  }

  if (value === null) {
    parent.ele("item").up();
    return;
  }

  if (Array.isArray(value)) {
    const itemElement = parent.ele("item");
    for (const child of value) {
      appendArrayItem(itemElement, child);
    }
    itemElement.up();
    return;
  }

  if (typeof value === "object") {
    const itemElement = parent.ele("item");
    for (const [childKey, childValue] of Object.entries(value)) {
      appendValueElement(itemElement, childKey, childValue);
    }
    itemElement.up();
    return;
  }

  parent.ele("item").txt(String(value)).up();
}
