export function createRuntimeToolCall(input = {}) {
  return {
    tool: normalizeString(input.tool, ""),
    callId: normalizeString(input.callId, ""),
    input: isRecord(input.input) || Array.isArray(input.input)
      ? structuredClone(input.input)
      : input.input ?? {}
  };
}

export function createRuntimePlan(input = {}) {
  return {
    summary: normalizeString(input.summary, ""),
    steps: normalizeStringList(input.steps),
    candidateTools: normalizeStringList(input.candidateTools ?? input.candidate_tools),
    completionCriteria: normalizeOptionalString(input.completionCriteria ?? input.completion_criteria)
  };
}

export function createRuntimeAskUser(input = {}) {
  return {
    question: normalizeString(input.question, ""),
    reason: normalizeOptionalString(input.reason),
    missingInputs: normalizeStringList(input.missingInputs ?? input.missing_inputs),
    options: normalizeStringList(input.options),
    answerFormat: normalizeOptionalString(input.answerFormat ?? input.answer_format)
  };
}

export function createToolDecisionEnvelope(input = {}) {
  const payload = normalizeString(input.protocol?.payload ?? input.rawXml, "");

  return {
    mode: "tool",
    outputKind: "tool_calls",
    protocol: {
      kind: normalizeString(input.protocol?.kind ?? input.protocolKind, "xml"),
      payload
    },
    rawXml: payload,
    toolCalls: (Array.isArray(input.toolCalls) ? input.toolCalls : []).map((toolCall) => createRuntimeToolCall(toolCall))
  };
}

export function createPlanDecisionEnvelope(input = {}) {
  const payload = normalizeString(input.protocol?.payload ?? input.rawXml, "");

  return {
    mode: "plan",
    outputKind: "plan",
    plan: createRuntimePlan(input.plan ?? input),
    protocol: {
      kind: normalizeString(input.protocol?.kind ?? input.protocolKind, "xml"),
      payload
    },
    rawXml: payload
  };
}

export function createAskUserDecisionEnvelope(input = {}) {
  const payload = normalizeString(input.protocol?.payload ?? input.rawXml, "");

  return {
    mode: "ask_user",
    outputKind: "ask_user",
    askUser: createRuntimeAskUser(input.askUser ?? input.ask_user ?? input),
    question: normalizeString(
      input.question
        ?? input.askUser?.question
        ?? input.ask_user?.question,
      ""
    ),
    protocol: {
      kind: normalizeString(input.protocol?.kind ?? input.protocolKind, "xml"),
      payload
    },
    rawXml: payload
  };
}

export function createAnswerDecisionEnvelope(input = {}) {
  const payload = normalizeString(input.protocol?.payload ?? input.rawXml, "");
  return {
    mode: "answer",
    outputKind: "answer",
    answer: normalizeString(input.answer, ""),
    rawXml: payload,
    protocol: {
      kind: normalizeString(input.protocol?.kind ?? input.protocolKind, "xml"),
      payload
    }
  };
}

export function isToolDecisionEnvelope(value) {
  return value?.mode === "tool" && Array.isArray(value.toolCalls);
}

export function isPlanDecisionEnvelope(value) {
  return value?.mode === "plan" && typeof value?.plan?.summary === "string";
}

export function isAnswerDecisionEnvelope(value) {
  return value?.mode === "answer" && typeof value.answer === "string";
}

export function isAskUserDecisionEnvelope(value) {
  return value?.mode === "ask_user" && typeof value?.askUser?.question === "string";
}

function normalizeString(value, fallback) {
  return typeof value === "string" ? value : fallback;
}

function normalizeOptionalString(value) {
  return typeof value === "string" ? value : null;
}

function normalizeStringList(value) {
  return (Array.isArray(value) ? value : [])
    .filter((item) => typeof item === "string")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
