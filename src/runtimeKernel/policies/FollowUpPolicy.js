import { loadPromptRegistry } from "../../prompts/index.js";

export function buildRuntimeFollowUpInstructions(options = {}) {
  return renderInstructionTemplates(
    options.templates ?? options.xmlRuntime?.followUp?.toolInstructions,
    options
  );
}

export function buildRuntimePlanningInstructions(options = {}) {
  return renderInstructionTemplates(
    options.templates ?? options.xmlRuntime?.followUp?.planInstructions,
    options
  );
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
