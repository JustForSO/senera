import {
  DEFAULT_RUNTIME_DECISION_STAGE_CATALOG,
  DEFAULT_RUNTIME_DECISION_STAGE_DEFINITIONS
} from "../../shared/XmlRuntimeDefaults.js";
import {
  areRuntimeDecisionOutputKindsXmlOnly,
  createRuntimeDecisionModeCatalog,
  formatRuntimeDecisionOutputKind,
  getRuntimeDecisionModeDefinition,
  listRuntimeDecisionModeDefinitions,
  isRuntimeDecisionOutputKind,
  resolveRuntimeDecisionProtocolKinds,
  RUNTIME_DECISION_OUTPUT_KINDS
} from "./RuntimeDecisionMode.js";

export {
  areRuntimeDecisionOutputKindsXmlOnly,
  createRuntimeDecisionModeCatalog,
  formatRuntimeDecisionOutputKind,
  getRuntimeDecisionModeDefinition,
  listRuntimeDecisionModeDefinitions,
  isRuntimeDecisionOutputKind,
  resolveRuntimeDecisionProtocolKinds,
  RUNTIME_DECISION_OUTPUT_KINDS
} from "./RuntimeDecisionMode.js";

const DEFAULT_STAGE_DEFINITIONS = DEFAULT_RUNTIME_DECISION_STAGE_DEFINITIONS;

export function createRuntimeDecisionStageCatalog(value = {}) {
  const rawDefinitions = isRecord(value?.definitions)
    ? value.definitions
    : (isRecord(value?.stages) ? value.stages : {});
  const normalizedDefinitions = {};

  for (const [stageName, defaults] of Object.entries(DEFAULT_STAGE_DEFINITIONS)) {
    normalizedDefinitions[stageName] = normalizeDecisionStage(stageName, rawDefinitions[stageName], defaults);
  }

  for (const [stageName, rawStage] of Object.entries(rawDefinitions)) {
    if (!normalizedDefinitions[stageName]) {
      normalizedDefinitions[stageName] = normalizeDecisionStage(stageName, rawStage, null);
    }
  }

  const requestedInitialStage = normalizeOptionalStageName(value?.initialStage);
  const initialStage = requestedInitialStage && normalizedDefinitions[requestedInitialStage]
    ? requestedInitialStage
    : DEFAULT_RUNTIME_DECISION_STAGE_CATALOG.initialStage;

  return {
    initialStage,
    definitions: normalizedDefinitions
  };
}

export function resolveRuntimeDecisionStage(catalog, stageName) {
  const normalizedCatalog = createRuntimeDecisionStageCatalog(catalog);
  const resolvedName = normalizeOptionalStageName(stageName) ?? normalizedCatalog.initialStage;
  const stage = normalizedCatalog.definitions[resolvedName];

  if (!stage) {
    throw new Error(`Unknown runtime decision stage "${resolvedName}".`);
  }

  return stage;
}

export function isRuntimeDecisionOutputAllowed(stage, kind) {
  return Array.isArray(stage?.allowedKinds) && stage.allowedKinds.includes(kind);
}

export function buildRuntimeDecisionAllowedOutputsSummary(stage, modeCatalog = undefined) {
  const allowedKinds = Array.isArray(stage?.allowedKinds) ? stage.allowedKinds : [];
  return allowedKinds.map((kind) => formatRuntimeDecisionOutputKind(kind, modeCatalog)).join(", ");
}

function normalizeDecisionStage(stageName, rawStage, defaults) {
  const allowedKinds = normalizeAllowedKinds(rawStage?.allowedKinds, defaults?.allowedKinds);
  return {
    name: stageName,
    allowedKinds,
    instructions: normalizeStringList(rawStage?.instructions, defaults?.instructions),
    xml: {
      requireSingleRoot: normalizeBoolean(
        rawStage?.xml?.requireSingleRoot,
        defaults?.xml?.requireSingleRoot ?? true
      ),
      allowMixedText: normalizeBoolean(
        rawStage?.xml?.allowMixedText,
        defaults?.xml?.allowMixedText ?? false
      )
    },
    transitions: {
      afterPlanStage: normalizeOptionalStageName(
        rawStage?.transitions?.afterPlanStage ?? defaults?.transitions?.afterPlanStage
      ),
      afterToolResultsStage: normalizeOptionalStageName(
        rawStage?.transitions?.afterToolResultsStage ?? defaults?.transitions?.afterToolResultsStage
      )
    }
  };
}

function normalizeAllowedKinds(value, fallback = []) {
  const normalized = uniqueStrings(Array.isArray(value) ? value : fallback)
    .filter((kind) => isRuntimeDecisionOutputKind(kind));
  return normalized.length > 0 ? normalized : ["answer"];
}

function normalizeBoolean(value, fallback) {
  return typeof value === "boolean" ? value : fallback;
}

function normalizeStringList(value, fallback = []) {
  const normalized = uniqueStrings(Array.isArray(value) ? value : fallback);
  return normalized.length > 0 ? normalized : [];
}

function normalizeOptionalStageName(value) {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : null;
}

function uniqueStrings(values) {
  return [...new Set(
    (Array.isArray(values) ? values : [])
      .filter((value) => typeof value === "string" && value.trim().length > 0)
      .map((value) => value.trim())
  )];
}

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
