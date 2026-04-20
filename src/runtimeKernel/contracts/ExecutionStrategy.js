export const EXECUTION_STRATEGY_MODES = Object.freeze([
  "plan_then_act",
  "direct_tool_or_answer",
  "answer_directly"
]);

export const EXECUTION_STRATEGY_COMPLEXITY_LEVELS = Object.freeze([
  "low",
  "medium",
  "high"
]);

export const EXECUTION_STRATEGY_RISK_LEVELS = Object.freeze([
  "low",
  "medium",
  "high"
]);

export function createRuntimeExecutionStrategy(input = {}) {
  const recommendedMode = normalizeEnumValue(
    input.recommendedMode ?? input.recommended_mode,
    EXECUTION_STRATEGY_MODES,
    "direct_tool_or_answer"
  );
  const complexity = normalizeEnumValue(
    input.complexity,
    EXECUTION_STRATEGY_COMPLEXITY_LEVELS,
    "low"
  );
  const riskLevel = normalizeEnumValue(
    input.riskLevel ?? input.risk_level,
    EXECUTION_STRATEGY_RISK_LEVELS,
    "low"
  );
  const prefillPlan = input.prefillPlan === true || input.prefill_plan === true;
  const reasons = normalizeStringList(input.reasons);

  return {
    recommendedMode,
    complexity,
    riskLevel,
    prefillPlan,
    reasons,
    summary: normalizeSummary(input.summary, {
      recommendedMode,
      complexity,
      riskLevel,
      prefillPlan,
      reasons
    }),
    sourceKind: normalizeOptionalString(input.sourceKind ?? input.source_kind),
    rawXml: normalizeOptionalString(input.rawXml ?? input.raw_xml)
  };
}

export function buildExecutionStrategySummary(strategy = {}) {
  const normalized = normalizeExecutionStrategyValues(strategy);
  const parts = [
    `Recommended execution mode: ${normalized.recommendedMode}.`,
    `Complexity: ${normalized.complexity}.`,
    `Risk: ${normalized.riskLevel}.`
  ];

  if (normalized.reasons.length > 0) {
    parts.push(`Reasons: ${normalized.reasons.join(" ")}`);
  }

  return parts.join(" ");
}

function normalizeSummary(value, strategy) {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : buildExecutionStrategySummary(strategy);
}

function normalizeExecutionStrategyValues(input = {}) {
  return {
    recommendedMode: normalizeEnumValue(
      input.recommendedMode ?? input.recommended_mode,
      EXECUTION_STRATEGY_MODES,
      "direct_tool_or_answer"
    ),
    complexity: normalizeEnumValue(
      input.complexity,
      EXECUTION_STRATEGY_COMPLEXITY_LEVELS,
      "low"
    ),
    riskLevel: normalizeEnumValue(
      input.riskLevel ?? input.risk_level,
      EXECUTION_STRATEGY_RISK_LEVELS,
      "low"
    ),
    prefillPlan: input.prefillPlan === true || input.prefill_plan === true,
    reasons: normalizeStringList(input.reasons)
  };
}

function normalizeEnumValue(value, allowedValues, fallback) {
  return typeof value === "string" && allowedValues.includes(value)
    ? value
    : fallback;
}

function normalizeOptionalString(value) {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : null;
}

function normalizeStringList(value) {
  return [...new Set(
    (Array.isArray(value) ? value : [])
      .filter((item) => typeof item === "string" && item.trim().length > 0)
      .map((item) => item.trim())
  )];
}
