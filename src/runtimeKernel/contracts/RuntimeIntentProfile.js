import {
  normalizeMemoryText,
  tokenizeMemoryText,
  uniqueStrings
} from "../../memoryBanks/MemoryText.js";

const INTENT_PROFILE_FIELDS = Object.freeze([
  "labels",
  "verbs",
  "subjects",
  "domains",
  "scenarios",
  "operations",
  "stateScopes"
]);

const DEFAULT_FIELD_WEIGHTS = Object.freeze({
  labels: 24,
  verbs: 20,
  subjects: 16,
  domains: 12,
  scenarios: 8
});

export function createRuntimeIntentProfile(input = {}) {
  return {
    labels: normalizeIntentField(input.labels),
    verbs: normalizeIntentField(input.verbs),
    subjects: normalizeIntentField(input.subjects),
    domains: normalizeIntentField(input.domains),
    scenarios: normalizeIntentField(input.scenarios),
    operations: normalizeIntentField(input.operations),
    stateScopes: normalizeIntentField(input.stateScopes)
  };
}

export function mergeRuntimeIntentProfiles(...profiles) {
  const merged = createRuntimeIntentProfile();

  for (const profile of profiles.filter(Boolean)) {
    for (const field of INTENT_PROFILE_FIELDS) {
      merged[field] = uniqueStrings([
        ...merged[field],
        ...normalizeIntentField(profile[field])
      ]);
    }
  }

  return merged;
}

export function createRuntimeIntentMatchContext(request) {
  return {
    tokens: new Set(tokenizeMemoryText(request)),
    text: normalizeMemoryText(request)
  };
}

export function matchRuntimeIntentTerms(requestOrContext, values) {
  const context = isIntentMatchContext(requestOrContext)
    ? requestOrContext
    : createRuntimeIntentMatchContext(requestOrContext);
  const matches = new Set();
  const rawValues = Array.isArray(values) ? values : [values];

  for (const rawValue of rawValues) {
    const normalizedValue = normalizeMemoryText(rawValue);
    if (normalizedValue.length > 0 && termMatches(context, normalizedValue)) {
      matches.add(normalizedValue);
    }

    for (const token of tokenizeMemoryText(rawValue)) {
      if (termMatches(context, token)) {
        matches.add(token);
      }
    }
  }

  return [...matches];
}

export function scoreRuntimeIntentProfile(profile, requestOrContext, options = {}) {
  const context = isIntentMatchContext(requestOrContext)
    ? requestOrContext
    : createRuntimeIntentMatchContext(requestOrContext);
  const normalized = createRuntimeIntentProfile(profile);
  const fieldWeights = {
    ...DEFAULT_FIELD_WEIGHTS,
    ...(options.fieldWeights ?? {})
  };
  const reasons = [];
  const matches = {};
  let value = 0;

  for (const field of Object.keys(fieldWeights)) {
    const fieldMatches = matchRuntimeIntentTerms(context, normalized[field]);
    if (fieldMatches.length === 0) {
      continue;
    }

    matches[field] = fieldMatches;
    value += fieldMatches.length * fieldWeights[field];
    reasons.push(`${formatIntentField(field)} match: ${fieldMatches.join(", ")}.`);
  }

  return {
    value,
    reasons,
    matches
  };
}

export function hasRuntimeIntentOperation(profile, operation) {
  const normalizedOperation = normalizeMemoryText(operation);
  return normalizedOperation.length > 0
    && createRuntimeIntentProfile(profile).operations.some((item) => normalizeMemoryText(item) === normalizedOperation);
}

export function hasRuntimeIntentStateScope(profile, scope) {
  const normalizedScope = normalizeMemoryText(scope);
  return normalizedScope.length > 0
    && createRuntimeIntentProfile(profile).stateScopes.some((item) => normalizeMemoryText(item) === normalizedScope);
}

export function buildRuntimeIntentSummary(profile) {
  const normalized = createRuntimeIntentProfile(profile);
  const parts = [];

  if (normalized.operations.length > 0) {
    parts.push(`operations ${normalized.operations.join(", ")}`);
  }
  if (normalized.stateScopes.length > 0) {
    parts.push(`state ${normalized.stateScopes.join(", ")}`);
  }
  if (normalized.subjects.length > 0) {
    parts.push(`subjects ${normalized.subjects.slice(0, 5).join(", ")}`);
  }
  if (normalized.domains.length > 0) {
    parts.push(`domains ${normalized.domains.slice(0, 4).join(", ")}`);
  }

  return parts.length > 0 ? parts.join("; ") : "No structured intent declared.";
}

export function buildRuntimeIntentLines(profile) {
  const normalized = createRuntimeIntentProfile(profile);

  return [
    normalized.labels.length > 0 ? `Intent labels: ${normalized.labels.join(", ")}.` : "Intent labels: none.",
    normalized.verbs.length > 0 ? `Intent verbs: ${normalized.verbs.join(", ")}.` : "Intent verbs: none.",
    normalized.subjects.length > 0 ? `Intent subjects: ${normalized.subjects.join(", ")}.` : "Intent subjects: none.",
    normalized.domains.length > 0 ? `Intent domains: ${normalized.domains.join(", ")}.` : "Intent domains: none.",
    normalized.operations.length > 0 ? `Intent operations: ${normalized.operations.join(", ")}.` : "Intent operations: none.",
    normalized.stateScopes.length > 0 ? `Intent state scopes: ${normalized.stateScopes.join(", ")}.` : "Intent state scopes: none.",
    normalized.scenarios.length > 0 ? `Intent scenarios: ${normalized.scenarios.join("; ")}.` : "Intent scenarios: none."
  ];
}

function normalizeIntentField(values) {
  return uniqueStrings(Array.isArray(values) ? values : [values]);
}

function isIntentMatchContext(value) {
  return Boolean(value)
    && typeof value === "object"
    && value.tokens instanceof Set
    && typeof value.text === "string";
}

function termMatches(context, candidate) {
  return candidate.length > 0
    && (context.tokens.has(candidate) || context.text.includes(candidate));
}

function formatIntentField(field) {
  switch (field) {
    case "labels":
      return "Intent label";
    case "verbs":
      return "Intent verb";
    case "subjects":
      return "Intent subject";
    case "domains":
      return "Intent domain";
    case "scenarios":
      return "Intent scenario";
    default:
      return "Intent";
  }
}
