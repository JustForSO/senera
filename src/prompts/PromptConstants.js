export const DEFAULT_PROMPTS_DIR = "prompts";
export const DEFAULT_PROMPT_STRICT_VARIABLES = true;
export const DEFAULT_PROMPT_MANIFEST_FILE = "PromptManifest.json";
export const DEFAULT_PROMPT_TEMPLATE_FILE = "Template.md.liquid";

export const PROMPT_MANIFEST_PATHS = Object.freeze({
  runtimeSystemCore: "system/core/PromptManifest.json",
  runtimeSystemRuntimeContext: "system/runtimeContext/PromptManifest.json",
  runtimeSystemToolCatalog: "system/toolCatalog/PromptManifest.json",
  runtimeSystemToolSkills: "system/toolSkills/PromptManifest.json",
  runtimeSystemPluginCatalog: "system/toolCatalog/PromptManifest.json",
  runtimeSystemPluginSkills: "system/toolSkills/PromptManifest.json",
  runtimeDecisionStagePrompt: "runtimeKernel/decisionStagePrompt/PromptManifest.json",
  runtimeVisibleToolsContext: "runtimeKernel/visibleToolsContext/PromptManifest.json",
  runtimeRepairSummary: "runtimeKernel/runtimeRepairSummary/PromptManifest.json",
  runtimeRepairHint: "runtimeKernel/runtimeRepairHint/PromptManifest.json",
  runtimeAgentExecutionStrategySystemPrompt: "agents/executionStrategy/system/PromptManifest.json",
  runtimeAgentExecutionStrategyRepairHint: "agents/executionStrategy/repairHint/PromptManifest.json",
  runtimeAgentPlanPrefillSystemPrompt: "agents/planPrefill/system/PromptManifest.json",
  runtimeAgentPlanPrefillRepairHint: "agents/planPrefill/repairHint/PromptManifest.json",
  runtimeAgentTurnDirectiveSystemPrompt: "agents/turnDirective/system/PromptManifest.json",
  runtimeAgentTurnDirectiveRepairHint: "agents/turnDirective/repairHint/PromptManifest.json",
  xmlBaselineDocumentError: "xmlBaseline/documentError/PromptManifest.json",
  xmlBaselineRepairHint: "xmlBaseline/repairHint/PromptManifest.json",
  xmlBaselineSyntaxValidationFailed: "xmlBaseline/syntaxValidationFailed/PromptManifest.json"
});
