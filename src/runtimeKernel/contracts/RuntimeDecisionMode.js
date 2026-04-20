import { TOOL_CALLS_ROOT_ELEMENT_NAME } from "../../xmlBaseline/XmlBaselineConstants.js";

function freezeModeDefinition(definition) {
  return Object.freeze({
    ...definition,
    protocol: Object.freeze({
      ...(definition.protocol ?? {})
    }),
    stagePromptHints: Object.freeze({
      ...(definition.stagePromptHints ?? {})
    })
  });
}

const DEFAULT_RUNTIME_DECISION_MODE_DEFINITIONS = Object.freeze({
  answer: freezeModeDefinition({
    kind: "answer",
    decisionMode: "answer",
    label: "<answer>",
    protocol: {
      kind: "xml",
      xmlRootName: "answer"
    },
    stagePromptHints: {}
  }),
  ask_user: freezeModeDefinition({
    kind: "ask_user",
    decisionMode: "ask_user",
    label: "<ask_user>",
    protocol: {
      kind: "xml",
      xmlRootName: "ask_user"
    },
    stagePromptHints: {}
  }),
  plan: freezeModeDefinition({
    kind: "plan",
    decisionMode: "plan",
    label: "<plan>",
    protocol: {
      kind: "xml",
      xmlRootName: "plan"
    },
    stagePromptHints: {}
  }),
  tool_calls: freezeModeDefinition({
    kind: "tool_calls",
    decisionMode: "tool",
    label: `<${TOOL_CALLS_ROOT_ELEMENT_NAME}>`,
    protocol: {
      kind: "xml",
      xmlRootName: TOOL_CALLS_ROOT_ELEMENT_NAME
    }
  })
});

export const DEFAULT_RUNTIME_DECISION_MODE_CATALOG = Object.freeze({
  definitions: DEFAULT_RUNTIME_DECISION_MODE_DEFINITIONS
});

export const RUNTIME_DECISION_OUTPUT_KINDS = Object.freeze(
  Object.keys(DEFAULT_RUNTIME_DECISION_MODE_DEFINITIONS)
);

export const RUNTIME_DECISION_XML_ROOT_NAMES = Object.freeze(
  listRuntimeDecisionModeDefinitions(DEFAULT_RUNTIME_DECISION_MODE_CATALOG)
    .map((definition) => definition.xmlRootName)
    .filter((rootName) => typeof rootName === "string" && rootName.length > 0)
);

export function createRuntimeDecisionModeCatalog(value = {}) {
  const rawDefinitions = isRecord(value?.definitions)
    ? value.definitions
    : (isRecord(value) ? value : {});
  const definitions = {};

  for (const kind of RUNTIME_DECISION_OUTPUT_KINDS) {
    definitions[kind] = normalizeModeDefinition(
      kind,
      rawDefinitions[kind],
      DEFAULT_RUNTIME_DECISION_MODE_DEFINITIONS[kind]
    );
  }

  return {
    definitions
  };
}

export function listRuntimeDecisionModeDefinitions(catalog = DEFAULT_RUNTIME_DECISION_MODE_CATALOG) {
  const normalizedCatalog = createRuntimeDecisionModeCatalog(catalog);
  return RUNTIME_DECISION_OUTPUT_KINDS.map((kind) => normalizedCatalog.definitions[kind]);
}

export function getRuntimeDecisionModeDefinition(kind, catalog = DEFAULT_RUNTIME_DECISION_MODE_CATALOG) {
  const normalizedCatalog = createRuntimeDecisionModeCatalog(catalog);
  return typeof kind === "string"
    ? normalizedCatalog.definitions[kind] ?? null
    : null;
}

export function isRuntimeDecisionOutputKind(value) {
  return typeof value === "string" && RUNTIME_DECISION_OUTPUT_KINDS.includes(value);
}

export function formatRuntimeDecisionOutputKind(kind, catalog = DEFAULT_RUNTIME_DECISION_MODE_CATALOG) {
  return getRuntimeDecisionModeDefinition(kind, catalog)?.label ?? String(kind ?? "");
}

export function getRuntimeDecisionXmlRootName(kind, catalog = DEFAULT_RUNTIME_DECISION_MODE_CATALOG) {
  return getRuntimeDecisionModeDefinition(kind, catalog)?.xmlRootName ?? null;
}

export function getRuntimeDecisionProtocolKind(kind, catalog = DEFAULT_RUNTIME_DECISION_MODE_CATALOG) {
  return getRuntimeDecisionModeDefinition(kind, catalog)?.protocol?.kind ?? null;
}

export function resolveRuntimeDecisionProtocolKinds(kinds, catalog = DEFAULT_RUNTIME_DECISION_MODE_CATALOG) {
  return [...new Set(
    normalizeKinds(kinds)
      .map((kind) => getRuntimeDecisionProtocolKind(kind, catalog))
      .filter((protocolKind) => typeof protocolKind === "string" && protocolKind.length > 0)
  )];
}

export function areRuntimeDecisionOutputKindsXmlOnly(kinds, catalog = DEFAULT_RUNTIME_DECISION_MODE_CATALOG) {
  const normalizedKinds = normalizeKinds(kinds);
  return normalizedKinds.length > 0
    && normalizedKinds.every((kind) => getRuntimeDecisionProtocolKind(kind, catalog) === "xml");
}

export function resolveRuntimeDecisionOutputKindByXmlRootName(rootName, catalog = DEFAULT_RUNTIME_DECISION_MODE_CATALOG) {
  if (typeof rootName !== "string" || rootName.length === 0) {
    return null;
  }

  return listRuntimeDecisionModeDefinitions(catalog).find((definition) => definition.xmlRootName === rootName)?.kind ?? null;
}

function normalizeModeDefinition(kind, rawDefinition, defaults) {
  const protocol = normalizeProtocol(
    rawDefinition?.protocol,
    defaults?.protocol
  );

  return freezeModeDefinition({
    kind,
    decisionMode: defaults?.decisionMode ?? kind,
    label: typeof rawDefinition?.label === "string" && rawDefinition.label.trim().length > 0
      ? rawDefinition.label.trim()
      : defaults?.label ?? String(kind),
    xmlRootName: protocol.xmlRootName ?? defaults?.xmlRootName ?? null,
    protocol,
    stagePromptHints: {
      ...(defaults?.stagePromptHints ?? {}),
      ...(isRecord(rawDefinition?.stagePromptHints) ? rawDefinition.stagePromptHints : {})
    }
  });
}

function normalizeProtocol(rawProtocol, defaults = {}) {
  return {
    kind: normalizeOptionalString(rawProtocol?.kind ?? defaults?.kind) ?? "xml",
    xmlRootName: normalizeOptionalString(rawProtocol?.xmlRootName ?? defaults?.xmlRootName)
  };
}

function normalizeKinds(kinds) {
  return (Array.isArray(kinds) ? kinds : [])
    .filter((kind) => typeof kind === "string" && kind.trim().length > 0)
    .map((kind) => kind.trim());
}

function normalizeOptionalString(value) {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : null;
}

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
