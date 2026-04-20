import {
  loadPromptRegistry,
  PROMPT_MANIFEST_PATHS,
  renderConfiguredPromptManifest
} from "../../prompts/index.js";

export function buildPlanPrefillAgentSystemPrompt(input = {}) {
  const identity = renderInstructionTemplates(
    input.systemPrompt?.identity,
    input
  );
  const decisionPolicy = renderInstructionTemplates(
    input.systemPrompt?.decisionPolicy,
    input
  );

  return renderConfiguredPromptManifest(
    PROMPT_MANIFEST_PATHS.runtimeAgentPlanPrefillSystemPrompt,
    {
      identity,
      decisionPolicy
    },
    {
      projectRoot: input.projectRoot
    }
  );
}

export function buildPlanPrefillRepairHintMarkdown(options = {}) {
  return renderConfiguredPromptManifest(
    PROMPT_MANIFEST_PATHS.runtimeAgentPlanPrefillRepairHint,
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
