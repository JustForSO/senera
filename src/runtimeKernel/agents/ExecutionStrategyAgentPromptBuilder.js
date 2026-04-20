import {
  loadPromptRegistry,
  PROMPT_MANIFEST_PATHS,
  renderConfiguredPromptManifest
} from "../../prompts/index.js";
import {
  EXECUTION_STRATEGY_COMPLEXITY_LEVELS,
  EXECUTION_STRATEGY_MODES,
  EXECUTION_STRATEGY_RISK_LEVELS
} from "../contracts/ExecutionStrategy.js";

export function buildExecutionStrategyAgentSystemPrompt(input = {}) {
  const identity = renderInstructionTemplates(
    input.systemPrompt?.identity,
    input
  );
  const decisionPolicy = renderInstructionTemplates(
    input.systemPrompt?.decisionPolicy,
    input
  );

  return renderConfiguredPromptManifest(
    PROMPT_MANIFEST_PATHS.runtimeAgentExecutionStrategySystemPrompt,
    {
      identity,
      decisionPolicy,
      executionStrategyModes: [...EXECUTION_STRATEGY_MODES],
      executionStrategyComplexityLevels: [...EXECUTION_STRATEGY_COMPLEXITY_LEVELS],
      executionStrategyRiskLevels: [...EXECUTION_STRATEGY_RISK_LEVELS]
    },
    {
      projectRoot: input.projectRoot
    }
  );
}

export function buildExecutionStrategyRepairHintMarkdown(options = {}) {
  return renderConfiguredPromptManifest(
    PROMPT_MANIFEST_PATHS.runtimeAgentExecutionStrategyRepairHint,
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
