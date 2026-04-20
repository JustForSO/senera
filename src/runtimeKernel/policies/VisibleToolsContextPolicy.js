import { estimateToolSkillTokens } from "../utils/ContextBudget.js";
import {
  PROMPT_MANIFEST_PATHS,
  renderConfiguredPromptManifest
} from "../../prompts/index.js";

export const DEFAULT_VISIBLE_TOOLS_CONTEXT_MAX_TOOLS = 8;

export function buildRuntimeVisibleToolsContextPrompt(options = {}) {
  const toolCatalog = options.toolCatalog;
  if (!toolCatalog || typeof toolCatalog.listSkillPrompts !== "function") {
    return "";
  }

  const visibleToolNames = (Array.isArray(options.visibleToolNames) ? options.visibleToolNames : [])
    .filter((name) => typeof name === "string" && name.trim().length > 0)
    .map((name) => name.trim());

  if (visibleToolNames.length === 0) {
    return "";
  }

  const toolOptions = options.toolOptions ?? {};
  const rawSkills = toolCatalog.listSkillPrompts(visibleToolNames, toolOptions);
  const skills = Array.isArray(rawSkills) ? rawSkills : [];
  if (skills.length === 0) {
    return "";
  }

  const maxTools = resolvePositiveInteger(
    options.maxTools,
    DEFAULT_VISIBLE_TOOLS_CONTEXT_MAX_TOOLS
  );
  const maxSkillTokens = resolveOptionalPositiveInteger(options.maxSkillTokens);

  const selectedSkills = [];
  const includedToolNames = [];
  const omittedToolNames = [];
  let totalTokens = 0;

  for (const skill of skills) {
    const toolName = typeof skill?.name === "string" ? skill.name.trim() : "";
    if (!toolName) {
      continue;
    }

    if (selectedSkills.length >= maxTools) {
      omittedToolNames.push(toolName);
      continue;
    }

    const cost = Math.max(1, estimateToolSkillTokens(skill));
    if (maxSkillTokens !== null && selectedSkills.length > 0 && totalTokens + cost > maxSkillTokens) {
      omittedToolNames.push(toolName);
      continue;
    }

    selectedSkills.push(skill);
    includedToolNames.push(toolName);
    totalTokens += cost;
  }

  const searchToolName = typeof options.searchToolName === "string" ? options.searchToolName.trim() : "";

  return renderConfiguredPromptManifest(
    PROMPT_MANIFEST_PATHS.runtimeVisibleToolsContext,
    {
      visibleToolNames,
      includedToolNames,
      omittedToolNames,
      skills: selectedSkills,
      searchToolName
    },
    {
      projectRoot: options.projectRoot
    }
  );
}

function resolvePositiveInteger(value, fallback) {
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

function resolveOptionalPositiveInteger(value) {
  if (value === undefined || value === null) {
    return null;
  }

  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return null;
  }

  return Math.floor(parsed);
}
