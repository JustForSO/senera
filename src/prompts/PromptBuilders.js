import { resolve } from "node:path";

import { PROMPT_MANIFEST_PATHS } from "./PromptConstants.js";
import { createToolProviderDescriptor } from "../toolProviders/index.js";
import {
  buildRuntimeSkillGroups,
  buildRuntimeToolGroups
} from "../runtimeTools/index.js";
import { loadRuntimeConfig } from "../shared/RuntimeConfig.js";
import {
  buildRuntimeIntentLines,
  buildRuntimeIntentSummary,
  createRuntimeIntentProfile
} from "../runtimeKernel/contracts/RuntimeIntentProfile.js";
import {
  renderConfiguredPromptManifest,
  renderPromptManifest
} from "./PromptManifestLoader.js";

const RUNTIME_SYSTEM_LAYER_DEFINITIONS = Object.freeze([
  {
    id: "system_core",
    title: "System Core",
    manifestPath: PROMPT_MANIFEST_PATHS.runtimeSystemCore,
    include: () => true
  },
  {
    id: "runtime_context",
    title: "Runtime Context",
    manifestPath: PROMPT_MANIFEST_PATHS.runtimeSystemRuntimeContext,
    include: () => true
  },
  {
    id: "tool_catalog",
    title: "Tool Catalog",
    manifestPath: PROMPT_MANIFEST_PATHS.runtimeSystemToolCatalog,
    include: () => true
  },
  {
    id: "candidate_tool_skills",
    title: "Candidate Tool Skills",
    manifestPath: PROMPT_MANIFEST_PATHS.runtimeSystemToolSkills,
    include: (context) => context.candidateToolSkills.length > 0
  }
]);

export function buildRuntimeSystemPromptLayers(context, options = {}) {
  const normalizedContext = normalizeRuntimeSystemPromptContext(context, options);

  return RUNTIME_SYSTEM_LAYER_DEFINITIONS
    .filter((layer) => layer.include(normalizedContext))
    .map((layer) => ({
      id: layer.id,
      title: layer.title,
      content: renderConfiguredPromptManifest(layer.manifestPath, normalizedContext, options)
    }))
    .filter((layer) => layer.content.length > 0);
}

export function buildRuntimeSystemPromptStack(context, options = {}) {
  const layers = buildRuntimeSystemPromptLayers(context, options);

  return {
    layers,
    prompt: joinPromptLayerContent(layers)
  };
}

export function buildXmlDocumentErrorMessage(context, options = {}) {
  return renderConfiguredPromptManifest(PROMPT_MANIFEST_PATHS.xmlBaselineDocumentError, context, options);
}

export function getDefaultRepairHintMarkdown(options = {}) {
  return renderConfiguredPromptManifest(PROMPT_MANIFEST_PATHS.xmlBaselineRepairHint, {}, options);
}

export function getXmlSyntaxValidationFailedMessage(options = {}) {
  return renderConfiguredPromptManifest(PROMPT_MANIFEST_PATHS.xmlBaselineSyntaxValidationFailed, {}, options);
}

export function buildPluginSkillPrompt(manifestPath, context, options = {}) {
  return renderPromptManifest(manifestPath, context, options);
}

function normalizeRuntimeSystemPromptContext(context, options = {}) {
  const projectRoot = resolve(options.projectRoot ?? process.cwd());
  const runtimeConfig = loadRuntimeConfig(projectRoot);
  const rawTools = Array.isArray(context?.tools)
    ? context.tools
    : Array.isArray(context?.plugins)
      ? context.plugins
      : [];
  const tools = rawTools.map((tool) => normalizeToolSummary(tool));
  const candidateToolSkills = Array.isArray(context?.candidateToolSkills)
    ? context.candidateToolSkills
    : Array.isArray(context?.candidatePluginSkills)
      ? context.candidatePluginSkills
      : [];

  return {
    timeZone: context?.timeZone ?? runtimeConfig.timeZone ?? "UTC",
    outputServer: context?.outputServer ?? {
      origin: "http://127.0.0.1:4310",
      routePath: "/artifacts"
    },
    memorySummary: context?.memorySummary ?? "No shared structured memory summary is available.",
    activeSessionId: context?.activeSessionId ?? "default",
    tools,
    toolGroups: Array.isArray(context?.toolGroups)
      ? context.toolGroups.map((group) => normalizeToolGroup(group))
      : buildRuntimeToolGroups(tools),
    candidateToolSkills,
    candidateToolSkillGroups: Array.isArray(context?.candidateToolSkillGroups)
      ? context.candidateToolSkillGroups
      : buildRuntimeSkillGroups(candidateToolSkills),
    toolCatalog: normalizeToolCatalogContext(context?.toolCatalog, tools),
    xmlRuntime: normalizeXmlRuntimeContext(context?.xmlRuntime ?? runtimeConfig.xmlRuntime),
    memoryRouting: normalizeMemoryRoutingContext(context?.memoryRouting),
    toolExposure: normalizeToolExposureContext(context?.toolExposure),
    mcpContext: normalizeMcpContext(context?.mcpContext),
    executionStrategy: normalizeExecutionStrategyContext(context?.executionStrategy)
  };
}

function joinPromptLayerContent(layers) {
  return layers.map((layer) => layer.content).join("\n\n");
}

function normalizeToolSummary(tool) {
  const contractSummary = typeof tool?.contract?.summary === "string" && tool.contract.summary.trim().length > 0
    ? tool.contract.summary.trim()
    : "No execution contract declared.";
  const intent = createRuntimeIntentProfile(tool?.intent);
  const provider = normalizeToolProvider(tool);

  return {
    ...(tool ?? {}),
    inputTypeSignature: typeof tool?.inputTypeSignature === "string" ? tool.inputTypeSignature : "",
    inputTypeSummary: typeof tool?.inputTypeSummary === "string" ? tool.inputTypeSummary : "",
    provider,
    contract: {
      ...(tool?.contract ?? {}),
      summary: contractSummary
    },
    intent: {
      ...intent,
      summary: typeof tool?.intent?.summary === "string" && tool.intent.summary.trim().length > 0
        ? tool.intent.summary.trim()
        : buildRuntimeIntentSummary(intent),
      lines: Array.isArray(tool?.intent?.lines) && tool.intent.lines.length > 0
        ? tool.intent.lines
        : buildRuntimeIntentLines(intent)
    }
  };
}

function normalizeToolGroup(group) {
  return {
    ...(group ?? {}),
    tools: Array.isArray(group?.tools) ? group.tools.map((tool) => normalizeToolSummary(tool)) : []
  };
}

function normalizeMemoryRoutingContext(value) {
  return {
    primaryBankId: typeof value?.primaryBankId === "string" ? value.primaryBankId : null,
    candidateBankIds: Array.isArray(value?.candidateBankIds) ? value.candidateBankIds : [],
    requestFocus: typeof value?.requestFocus === "string" ? value.requestFocus : "general",
    summary: typeof value?.summary === "string" && value.summary.trim().length > 0
      ? value.summary
      : "No preferred memory bank was inferred from the current request."
  };
}

function normalizeToolExposureContext(value) {
  return {
    prioritizedToolNames: Array.isArray(value?.prioritizedToolNames) ? value.prioritizedToolNames : [],
    summary: typeof value?.summary === "string" && value.summary.trim().length > 0
      ? value.summary
      : "No prioritized tools were inferred from the current request."
  };
}

function normalizeMcpContext(value) {
  return {
    enabled: value?.enabled === true,
    serverCount: Number.isInteger(value?.serverCount) ? value.serverCount : 0,
    summary: typeof value?.summary === "string" && value.summary.trim().length > 0
      ? value.summary
      : "No MCP servers are connected.",
    servers: Array.isArray(value?.servers)
      ? value.servers.map((server) => ({
        serverId: typeof server?.serverId === "string" ? server.serverId : "mcp",
        title: typeof server?.title === "string" ? server.title : (typeof server?.serverId === "string" ? server.serverId : "MCP Server"),
        transport: typeof server?.transport === "string" ? server.transport : "unknown",
        tools: Array.isArray(server?.tools) ? server.tools : [],
        resources: Array.isArray(server?.resources) ? server.resources : [],
        prompts: Array.isArray(server?.prompts) ? server.prompts : []
      }))
      : []
  };
}

function normalizeExecutionStrategyContext(value) {
  return {
    recommendedMode: typeof value?.recommendedMode === "string" ? value.recommendedMode : "direct_tool_or_answer",
    complexity: typeof value?.complexity === "string" ? value.complexity : "low",
    riskLevel: typeof value?.riskLevel === "string" ? value.riskLevel : "low",
    sourceKind: typeof value?.sourceKind === "string" ? value.sourceKind : "",
    reasons: Array.isArray(value?.reasons) ? value.reasons : [],
    summary: typeof value?.summary === "string" && value.summary.trim().length > 0
      ? value.summary
      : "Recommended execution mode: direct_tool_or_answer. Complexity: low. Risk: low."
  };
}

function normalizeToolCatalogContext(value, tools) {
  const totalToolCount = Number.isInteger(value?.totalToolCount)
    ? value.totalToolCount
    : tools.length;
  const visibleToolCount = Number.isInteger(value?.visibleToolCount)
    ? value.visibleToolCount
    : tools.length;
  const hiddenToolCount = Number.isInteger(value?.hiddenToolCount)
    ? value.hiddenToolCount
    : Math.max(0, totalToolCount - visibleToolCount);

  return {
    disclosureEnabled: value?.disclosureEnabled === true,
    disclosureMode: typeof value?.disclosureMode === "string" ? value.disclosureMode : "full",
    searchToolEnabled: value?.searchToolEnabled === true,
    searchToolName: typeof value?.searchToolName === "string" ? value.searchToolName : "",
    totalToolCount,
    visibleToolCount,
    hiddenToolCount,
    visibleToolNames: Array.isArray(value?.visibleToolNames) ? value.visibleToolNames : tools.map((tool) => tool.name),
    hiddenGroups: Array.isArray(value?.hiddenGroups) ? value.hiddenGroups : [],
    summary: typeof value?.summary === "string" && value.summary.trim().length > 0
      ? value.summary
      : (hiddenToolCount > 0
        ? `Visible tools in prompt: ${visibleToolCount}. Hidden tools behind progressive disclosure: ${hiddenToolCount}.`
        : `All ${visibleToolCount} registered tools are visible in the prompt.`)
  };
}

function normalizeXmlRuntimeContext(value) {
  return {
    systemPrompt: {
      identity: Array.isArray(value?.systemPrompt?.identity) ? value.systemPrompt.identity : [],
      decisionPolicy: Array.isArray(value?.systemPrompt?.decisionPolicy) ? value.systemPrompt.decisionPolicy : []
    },
    progressiveDisclosure: {
      enabled: value?.progressiveDisclosure?.enabled === true,
      mode: typeof value?.progressiveDisclosure?.mode === "string" ? value.progressiveDisclosure.mode : "full",
      maxVisibleTools: Number.isInteger(value?.progressiveDisclosure?.maxVisibleTools)
        ? value.progressiveDisclosure.maxVisibleTools
        : 0,
      searchTool: {
        enabled: value?.progressiveDisclosure?.searchTool?.enabled === true,
        name: typeof value?.progressiveDisclosure?.searchTool?.name === "string"
          ? value.progressiveDisclosure.searchTool.name
          : ""
      }
    }
  };
}

function normalizeToolProvider(tool) {
  if (tool?.provider && typeof tool.provider === "object" && !Array.isArray(tool.provider)) {
    return createToolProviderDescriptor(tool.provider);
  }

  if (tool?.source === "plugin") {
    const inferredTransport = typeof tool?.transport === "string" && tool.transport.trim().length > 0
      ? tool.transport.trim()
      : typeof tool?.runtime === "string" && tool.runtime.trim().length > 0
        ? "child_process"
        : "connected";
    return createToolProviderDescriptor({
      source: "plugin",
      transport: inferredTransport,
      sourceId: typeof tool?.name === "string" && tool.name.length > 0 ? tool.name : "plugin",
      runtime: typeof tool?.runtime === "string" && tool.runtime.length > 0 ? tool.runtime : null,
      server: typeof tool?.server === "string" && tool.server.length > 0
        ? tool.server
        : typeof tool?.mcpServer?.serverId === "string" && tool.mcpServer.serverId.length > 0
          ? tool.mcpServer.serverId
          : null,
      remoteToolName: typeof tool?.name === "string" && tool.name.length > 0 ? tool.name : null
    });
  }

  return createToolProviderDescriptor({
    kind: "builtin",
    transport: "inproc",
    sourceId: "runtime_builtin",
    remoteToolName: typeof tool?.name === "string" && tool.name.length > 0 ? tool.name : null
  });
}
