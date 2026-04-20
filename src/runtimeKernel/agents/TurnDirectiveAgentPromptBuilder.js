import {
  loadPromptRegistry,
  PROMPT_MANIFEST_PATHS,
  renderConfiguredPromptManifest
} from "../../prompts/index.js";
import { RUNTIME_DECISION_OUTPUT_KINDS } from "../contracts/RuntimeDecisionMode.js";
import { TURN_DIRECTIVE_CONFIDENCE_LEVELS } from "../contracts/TurnDirective.js";

export function buildTurnDirectiveAgentSystemPrompt(input = {}) {
  const identity = renderInstructionTemplates(
    input.systemPrompt?.identity,
    input
  );
  const decisionPolicy = renderInstructionTemplates(
    input.systemPrompt?.decisionPolicy,
    input
  );

  return renderConfiguredPromptManifest(
    PROMPT_MANIFEST_PATHS.runtimeAgentTurnDirectiveSystemPrompt,
    {
      identity,
      decisionPolicy,
      runtimeDecisionKinds: [...RUNTIME_DECISION_OUTPUT_KINDS],
      turnDirectiveConfidenceLevels: [...TURN_DIRECTIVE_CONFIDENCE_LEVELS]
    },
    {
      projectRoot: input.projectRoot
    }
  );
}

export function buildTurnDirectiveRepairHintMarkdown(options = {}) {
  return renderConfiguredPromptManifest(
    PROMPT_MANIFEST_PATHS.runtimeAgentTurnDirectiveRepairHint,
    {},
    {
      projectRoot: options.projectRoot
    }
  );
}

function renderInstructionTemplates(templates, context = {}) {
  const promptRegistry = loadPromptRegistry({
    projectRoot: context.projectRoot
  });

  return (Array.isArray(templates) ? templates : [])
    .map((template) => (
      typeof template === "string"
        ? promptRegistry.renderString(template, context)
        : ""
    ))
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

