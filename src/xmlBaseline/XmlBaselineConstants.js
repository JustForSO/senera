export const XML_ATTRIBUTE_PREFIX = "@_";
export const XML_TEXT_NODE_NAME = "#text";

export const XML_PARSER_OPTIONS = Object.freeze({
  ignoreAttributes: false,
  attributeNamePrefix: XML_ATTRIBUTE_PREFIX,
  textNodeName: XML_TEXT_NODE_NAME,
  trimValues: true,
  parseTagValue: false,
  parseAttributeValue: false
});

export const XML_SCHEMA_VALIDATOR_OPTIONS = Object.freeze({
  allErrors: true,
  coerceTypes: true,
  strict: false,
  useDefaults: true
});

export const TOOL_CALLS_ROOT_ELEMENT_NAME = "tool_calls";
export const TOOL_CALL_ELEMENT_NAME = "tool_call";
export const TOOL_CALL_ARGUMENTS_ELEMENT_NAME = "arguments";
export const TOOL_RESULTS_ROOT_ELEMENT_NAME = "tool_results";
export const TOOL_RESULT_ELEMENT_NAME = "tool_result";
export const TOOL_NAME_ATTRIBUTE_NAME = "tool";
export const TOOL_CALL_ID_ATTRIBUTE_NAME = "id";
export const TOOL_RESULT_ID_ATTRIBUTE_NAME = "tool_call_id";
export const TOOL_RESULT_STATUS_ATTRIBUTE_NAME = "status";
export const REPAIR_DIAGNOSTIC_ROOT_NAME = "diagnostic";

export function getToolCallElementPath(index) {
  return `/${TOOL_CALLS_ROOT_ELEMENT_NAME}[0]/${TOOL_CALL_ELEMENT_NAME}[${index}]`;
}

export function getToolCallArgumentsElementPath(index) {
  return `${getToolCallElementPath(index)}/${TOOL_CALL_ARGUMENTS_ELEMENT_NAME}[0]`;
}
