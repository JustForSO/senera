export function buildToolCallPointer(callLabel, suffix = "") {
  return `/tool_calls/${callLabel}${suffix}`;
}

export function buildToolCallArgumentsPointer(callLabel, pointer = "") {
  const normalizedPointer = typeof pointer === "string" ? pointer : "";
  return `/tool_calls/${callLabel}/arguments${normalizedPointer}`;
}

export function buildPlanPointer(pointer = "") {
  return `/plan${typeof pointer === "string" ? pointer : ""}`;
}

export function buildAnswerPointer(pointer = "") {
  return `/answer${typeof pointer === "string" ? pointer : ""}`;
}

export function buildExecutionStrategyPointer(pointer = "") {
  return `/execution_strategy${typeof pointer === "string" ? pointer : ""}`;
}

export function buildAskUserPointer(pointer = "") {
  return `/ask_user${typeof pointer === "string" ? pointer : ""}`;
}

export function buildTurnDirectivePointer(pointer = "") {
  return `/turn_directive${typeof pointer === "string" ? pointer : ""}`;
}

export function createContractIssue(message, pointer = "", location = null, phase = "schema_validation") {
  return {
    phase,
    keyword: "contract",
    message,
    pointer,
    line: location?.line ?? null,
    column: location?.column ?? null,
    jsonLine: null,
    jsonColumn: null
  };
}

export function getToolCallLabel(callId, index) {
  return typeof callId === "string" && callId.length > 0 ? callId : `index_${index}`;
}
