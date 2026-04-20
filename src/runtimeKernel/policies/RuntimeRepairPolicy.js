import {
  areRuntimeDecisionOutputKindsXmlOnly,
  formatRuntimeDecisionOutputKind,
  resolveRuntimeDecisionProtocolKinds
} from "../contracts/RuntimeDecisionStage.js";
import { buildSchemaTypeSignatures } from "../../jsonSchema/index.js";
import {
  PROMPT_MANIFEST_PATHS,
  renderConfiguredPromptManifest
} from "../../prompts/index.js";

export function buildRuntimeRepairHintMarkdown(context = {}) {
  const expectedOutput = context.expectedOutput ?? {};
  const allowedKinds = Array.isArray(expectedOutput.allowedKinds) ? expectedOutput.allowedKinds : [];

  const allowedOutputLabels = allowedKinds.map((kind) =>
    formatRuntimeDecisionOutputKind(kind, context.modeCatalog)
  );

  return renderConfiguredPromptManifest(
    PROMPT_MANIFEST_PATHS.runtimeRepairHint,
    {
      allowedOutputLabels,
      expectedOutput: {
        xmlOnly: expectedOutput.xmlOnly === true,
        requireSingleRoot: expectedOutput.requireSingleRoot === true,
        allowMixedText: expectedOutput.allowMixedText === true
      },
      toolReferences: Array.isArray(context.toolReferences) ? context.toolReferences : []
    },
    {
      projectRoot: context.projectRoot
    }
  );
}

export function buildRuntimeRepairSummary(failureKind, options = {}) {
  return renderConfiguredPromptManifest(
    PROMPT_MANIFEST_PATHS.runtimeRepairSummary,
    {
      failureKind: typeof failureKind === "string" && failureKind.trim().length > 0
        ? failureKind.trim()
        : "unknown"
    },
    {
      projectRoot: options.projectRoot
    }
  );
}

export function createRuntimeRepairExpectedOutput(stage = {}, allowedKinds = null, modeCatalog = null) {
  const normalizedAllowedKinds = Array.isArray(allowedKinds) && allowedKinds.length > 0
    ? allowedKinds
    : (Array.isArray(stage.allowedKinds) ? stage.allowedKinds : []);
  const protocolKinds = resolveRuntimeDecisionProtocolKinds(normalizedAllowedKinds, modeCatalog);

  return {
    stageName: typeof stage.name === "string" ? stage.name : "decision",
    allowedKinds: normalizedAllowedKinds,
    protocolKinds,
    xmlOnly: areRuntimeDecisionOutputKindsXmlOnly(normalizedAllowedKinds, modeCatalog),
    requireSingleRoot: stage?.xml?.requireSingleRoot !== false,
    allowMixedText: stage?.xml?.allowMixedText === true
  };
}

export function serializeRuntimeRepairToolReference(binding) {
  if (!binding || typeof binding !== "object") {
    return null;
  }

  const summary = binding.summary ?? {};
  const name = typeof binding.name === "string" && binding.name.length > 0
    ? binding.name
    : (typeof summary.name === "string" ? summary.name : "");
  if (name.length === 0) {
    return null;
  }

  const inputTypeSignatures = buildSchemaTypeSignatures(binding.inputSchema ?? {}, {
    aliasName: "Input"
  });
  const requiredInputs = normalizeStringList(summary.requiredInputs);
  const optionalInputs = normalizeStringList(summary.optionalInputs);

  return {
    name,
    title: typeof binding.title === "string" && binding.title.length > 0
      ? binding.title
      : (typeof summary.title === "string" ? summary.title : name),
    description: typeof binding.description === "string"
      ? binding.description
      : (typeof summary.description === "string" ? summary.description : ""),
    inputTypeSignature: typeof summary.inputTypeSignature === "string" && summary.inputTypeSignature.length > 0
      ? summary.inputTypeSignature
      : inputTypeSignatures.detailed,
    inputTypeSummary: typeof summary.inputTypeSummary === "string" && summary.inputTypeSummary.length > 0
      ? summary.inputTypeSummary
      : inputTypeSignatures.compact,
    requiredInputs: requiredInputs.length > 0
      ? requiredInputs
      : inferInputNames(binding.inputSchema, true),
    optionalInputs: optionalInputs.length > 0
      ? optionalInputs
      : inferInputNames(binding.inputSchema, false)
  };
}

function normalizeStringList(value) {
  return (Array.isArray(value) ? value : [])
    .filter((item) => typeof item === "string" && item.trim().length > 0)
    .map((item) => item.trim());
}

function inferInputNames(schema, requiredOnly) {
  const properties = schema && typeof schema === "object" && !Array.isArray(schema) && schema.properties
    ? schema.properties
    : {};
  const required = new Set(Array.isArray(schema?.required) ? schema.required : []);

  return Object.keys(properties)
    .filter((name) => requiredOnly ? required.has(name) : !required.has(name))
    .sort((left, right) => left.localeCompare(right));
}
