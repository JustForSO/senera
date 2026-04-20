import { RUNTIME_DECISION_OUTPUT_KINDS } from "./RuntimeDecisionMode.js";

export const TURN_DIRECTIVE_CONFIDENCE_LEVELS = Object.freeze([
  "low",
  "medium",
  "high"
]);

export function createRuntimeTurnDirective(input = {}) {
  const allowedKinds = normalizeAllowedKinds(input.allowedKinds ?? input.allowed_kinds);
  const preferredKindRaw = normalizeOptionalString(input.preferredKind ?? input.preferred_kind);
  const preferredKind = preferredKindRaw && allowedKinds.includes(preferredKindRaw)
    ? preferredKindRaw
    : null;
  const confidence = normalizeEnumValue(
    input.confidence,
    TURN_DIRECTIVE_CONFIDENCE_LEVELS,
    "medium"
  );
  const reasons = normalizeStringList(input.reasons);

  return {
    allowedKinds,
    preferredKind,
    confidence,
    reasons,
    summary: normalizeSummary(input.summary, {
      allowedKinds,
      preferredKind,
      confidence,
      reasons
    }),
    sourceKind: normalizeOptionalString(input.sourceKind ?? input.source_kind),
    rawXml: normalizeOptionalString(input.rawXml ?? input.raw_xml),
    modelTurns: Array.isArray(input.modelTurns) ? input.modelTurns : undefined
  };
}

export function buildTurnDirectiveSummary(directive = {}) {
  const normalized = normalizeTurnDirectiveValues(directive);
  const allowed = normalized.allowedKinds.map((kind) => `<${kind}>`).join(", ");
  const preferred = normalized.preferredKind ? `<${normalized.preferredKind}>` : "none";
  const parts = [
    `Preferred output: ${preferred}.`,
    `Allowed outputs: ${allowed || "none"}.`,
    `Confidence: ${normalized.confidence}.`
  ];

  if (normalized.reasons.length > 0) {
    parts.push(`Reasons: ${normalized.reasons.join(" ")}`);
  }

  return parts.join(" ");
}

function normalizeSummary(value, directive) {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : buildTurnDirectiveSummary(directive);
}

function normalizeTurnDirectiveValues(input = {}) {
  return {
    allowedKinds: normalizeAllowedKinds(input.allowedKinds ?? input.allowed_kinds),
    preferredKind: normalizeOptionalString(input.preferredKind ?? input.preferred_kind),
    confidence: normalizeEnumValue(
      input.confidence,
      TURN_DIRECTIVE_CONFIDENCE_LEVELS,
      "medium"
    ),
    reasons: normalizeStringList(input.reasons)
  };
}

function normalizeAllowedKinds(value) {
  const normalized = [...new Set(
    (Array.isArray(value) ? value : [])
      .filter((kind) => typeof kind === "string" && kind.trim().length > 0)
      .map((kind) => kind.trim())
      .filter((kind) => RUNTIME_DECISION_OUTPUT_KINDS.includes(kind))
  )];

  return normalized.length > 0 ? normalized : ["answer"];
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

