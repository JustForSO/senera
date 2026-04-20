import { loadPromptRegistry } from "../../prompts/index.js";
import {
  areRuntimeDecisionOutputKindsXmlOnly,
  buildRuntimeDecisionAllowedOutputsSummary,
  createRuntimeDecisionModeCatalog,
  listRuntimeDecisionModeDefinitions,
  resolveRuntimeDecisionProtocolKinds
} from "../contracts/RuntimeDecisionStage.js";
import {
  PROMPT_MANIFEST_PATHS,
  renderConfiguredPromptManifest
} from "../../prompts/index.js";

export function buildRuntimeDecisionStagePrompt(options = {}) {
  const stage = options.stage ?? {};
  const modeCatalog = createRuntimeDecisionModeCatalog(
    options.decisionModes ?? options.xmlRuntime?.decisionModes ?? {}
  );
  const allowedKinds = Array.isArray(stage.allowedKinds) ? stage.allowedKinds : [];
  const xmlOnly = areRuntimeDecisionOutputKindsXmlOnly(allowedKinds, modeCatalog);
  const protocolKinds = resolveRuntimeDecisionProtocolKinds(allowedKinds, modeCatalog);
  const instructions = renderInstructionTemplates(stage.instructions, options);

  return renderConfiguredPromptManifest(
    PROMPT_MANIFEST_PATHS.runtimeDecisionStagePrompt,
    {
      stageName: typeof stage.name === "string" && stage.name.length > 0 ? stage.name : "decision",
      allowedOutputsSummary: buildRuntimeDecisionAllowedOutputsSummary(stage, modeCatalog) || "<answer>",
      xmlOnly,
      requireSingleRoot: stage?.xml?.requireSingleRoot !== false,
      allowMixedText: stage?.xml?.allowMixedText === true,
      hasXmlProtocol: protocolKinds.includes("xml"),
      modeHints: buildStageModeHints(stage, modeCatalog),
      instructions
    },
    {
      projectRoot: options.projectRoot
    }
  );
}

function buildStageModeHints(stage = {}, modeCatalog) {
  const allowedKinds = Array.isArray(stage.allowedKinds) ? stage.allowedKinds : [];

  return listRuntimeDecisionModeDefinitions(modeCatalog)
    .map((definition) => {
      const hints = definition.stagePromptHints ?? {};
      const hint = allowedKinds.includes(definition.kind)
        ? hints.allowed
        : hints.disallowed;
      return typeof hint === "string" && hint.trim().length > 0
        ? hint.trim()
        : null;
    })
    .filter(Boolean);
}

function renderInstructionTemplates(templates, context = {}) {
  const promptRegistry = loadPromptRegistry({
    projectRoot: context.projectRoot
  });
  const renderContext = {
    ...context,
    memoryRouting: {
      primaryBankId: null,
      ...(context.memoryRouting ?? {})
    },
    executionStrategy: {
      recommendedMode: "direct_tool_or_answer",
      ...(context.executionStrategy ?? {})
    }
  };

  return (Array.isArray(templates) ? templates : [])
    .map((template) => (
      typeof template === "string"
        ? promptRegistry.renderString(template, renderContext)
        : ""
    ))
    .map((instruction) => instruction.trim())
    .filter((instruction) => instruction.length > 0);
}
