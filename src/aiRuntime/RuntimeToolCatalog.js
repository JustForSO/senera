import { relative, resolve as resolvePath } from "node:path";

import { McpContextDiscoveryService } from "../mcp/index.js";
import { RuntimeContextPlanner, RuntimeToolRegistry } from "../runtimeKernel/index.js";
import { buildRuntimeSkillGroups, buildRuntimeToolGroups } from "../runtimeTools/index.js";
import { OpenAIEmbeddingsClient } from "./OpenAIEmbeddingsClient.js";
import { OpenAIRerankClient } from "./OpenAIRerankClient.js";
import { createRuntimeCatalogSearchToolBinding } from "./RuntimeCatalogSearchToolBinding.js";
import { getDefaultRuntimeConfig } from "../shared/RuntimeConfig.js";
import { estimateToolSkillTokens } from "../runtimeKernel/utils/ContextBudget.js";
import { ToolEmbeddingsRepository } from "./toolSearch/ToolEmbeddingsRepository.js";
import { ToolSearchEngineV1 } from "./toolSearch/ToolSearchEngineV1.js";
import { resolveSearchToolName as resolveSearchToolNameFromConfig } from "../shared/XmlRuntimeConfigUtils.js";

const DEFAULT_XML_RUNTIME_CONFIG = Object.freeze(getDefaultRuntimeConfig().xmlRuntime);

export class RuntimeToolCatalog {
  constructor(options) {
    this.projectRoot = typeof options.projectRoot === "string" && options.projectRoot.trim().length > 0
      ? options.projectRoot.trim()
      : process.cwd();
    this.pluginRegistry = options.pluginRegistry;
    this.sceneMemoryService = options.sceneMemoryService ?? null;
    this.memoryBankService = options.memoryBankService ?? null;
    this.runtimeConfig = options.runtimeConfig ?? null;
    this.xmlRuntimeConfig = options.xmlRuntimeConfig ?? options.runtimeConfig?.xmlRuntime ?? DEFAULT_XML_RUNTIME_CONFIG;
    this.toolRegistry = options.toolRegistry ?? new RuntimeToolRegistry({
      pluginRegistry: this.pluginRegistry,
      builtinTools: options.builtinTools,
      providers: options.providers ?? options.toolProviders,
      additionalProviders: options.additionalProviders,
      mcpServerRegistry: options.mcpServerRegistry,
      mcpSessionManager: options.mcpSessionManager,
      mcpDiscoveryService: options.mcpDiscoveryService
    });
    this.contextPlanner = options.contextPlanner ?? new RuntimeContextPlanner({
      pluginRegistry: this.pluginRegistry,
      sceneMemoryService: this.sceneMemoryService,
      memoryBankService: this.memoryBankService,
      toolRegistry: this.toolRegistry,
      executionStrategyResolver: options.executionStrategyResolver,
      contextProviderRegistry: options.contextProviderRegistry,
      mcpContextService: options.mcpContextService
        ?? (options.mcpSessionManager && options.mcpServerRegistry?.isEnabled?.()
          ? new McpContextDiscoveryService({
            serverRegistry: options.mcpServerRegistry,
            sessionManager: options.mcpSessionManager
          })
          : null)
    });
    this.toolSearchEngine = options.toolSearchEngine ?? createToolSearchEngine({
      projectRoot: this.projectRoot,
      memoryDir: resolveToolSearchMemoryDir({
        runtimeConfig: this.runtimeConfig,
        memoryBankService: this.memoryBankService,
        sceneMemoryService: this.sceneMemoryService,
        xmlRuntimeConfig: this.xmlRuntimeConfig,
        projectRoot: this.projectRoot
      }),
      toolSearchConfig: this.xmlRuntimeConfig?.toolSearch,
      embeddingsClient: options.toolSearchEmbeddingsClient,
      rerankClient: options.toolSearchRerankClient,
      embeddingsRepository: options.toolSearchEmbeddingsRepository
    });
    this.overlayBindings = createOverlayBindings({
      xmlRuntimeConfig: this.xmlRuntimeConfig,
      searchTools: (query, searchOptions) => this.searchTools(query, searchOptions)
    });
  }

  async refresh(options = {}) {
    if (typeof this.toolRegistry.refresh === "function") {
      await this.toolRegistry.refresh(options);
    }
  }

  listAll(options = {}) {
    return listMergedBindingSummaries(this.toolRegistry.list(options), this.overlayBindings);
  }

  list(options = {}) {
    const visibleToolNames = resolveVisibleToolNameSet(options.visibleToolNames);
    const merged = this.listAll(options);

    if (!visibleToolNames) {
      return merged;
    }

    return merged.filter((tool) => visibleToolNames.has(tool.name));
  }

  get(name, options = {}) {
    const visibleToolNames = resolveVisibleToolNameSet(options.visibleToolNames);
    if (visibleToolNames && !visibleToolNames.has(name)) {
      const searchToolName = resolveSearchToolNameFromConfig(this.xmlRuntimeConfig);
      const hint = searchToolName ? ` Use ${searchToolName} to reveal additional tools.` : "";
      const error = new Error(`Tool \"${name}\" is not currently visible in this session.${hint}`);
      error.code = "TOOL_NOT_VISIBLE";
      throw error;
    }

    return this.overlayBindings.get(name) ?? this.toolRegistry.get(name, options);
  }

  listSkillPrompts(names, options = {}) {
    if (!Array.isArray(names) || names.length === 0) {
      return [];
    }

    const visibleToolNames = resolveVisibleToolNameSet(options.visibleToolNames);
    const filteredNames = visibleToolNames
      ? names.filter((name) => visibleToolNames.has(name))
      : names;

    return filteredNames.map((name) => {
      const overlayBinding = this.overlayBindings.get(name);
      return overlayBinding?.skillPrompt ?? this.toolRegistry.get(name, options).skillPrompt;
    });
  }

  async execute(name, input, options = {}) {
    await this.refresh(options);
    // Enforce visibility gating (if configured) before invoking the tool.
    this.get(name, options);
    const overlayBinding = this.overlayBindings.get(name);
    if (overlayBinding) {
      return overlayBinding.execute(input, options);
    }
    return this.toolRegistry.execute(name, input, options);
  }

  async planContext(options = {}) {
    return this.contextPlanner.plan({
      ...applyContextPlanningDefaults(options, this.xmlRuntimeConfig.contextPlanning),
      listSkillPrompts: (names) => this.listSkillPrompts(names, options),
      tools: Array.isArray(options.tools) ? options.tools : this.listAll(options)
    });
  }

  async buildSystemPromptContext(options = {}) {
    const plan = await this.planContext(options);
    const disclosed = applyPromptToolDisclosure({
      ...plan.promptContext,
      xmlRuntime: this.xmlRuntimeConfig
    }, {
      progressiveDisclosure: this.xmlRuntimeConfig.progressiveDisclosure,
      tools: this.listAll(options)
    });

    return ensureVisibleToolSkills(disclosed, {
      listSkillPrompts: (names) => this.listSkillPrompts(names, options),
      maxSkillTokens: this.xmlRuntimeConfig.contextPlanning?.toolExposure?.maxCandidateSkillTokens
    });
  }

  async buildSceneContext(options = {}) {
    return this.contextPlanner.buildSceneContext(options);
  }

  async buildMemoryBankContext(options = {}) {
    return this.contextPlanner.buildMemoryBankContext(options);
  }

  async buildSharedContextXml(options = {}) {
    return this.contextPlanner.buildSharedContextXml(
      applyContextPlanningDefaults(options, this.xmlRuntimeConfig.contextPlanning)
    );
  }

  async buildMemoryBankContextXml(options = {}) {
    return this.contextPlanner.buildMemoryBankContextXml(options);
  }

  async buildSceneContextXml(options = {}) {
    return this.contextPlanner.buildSceneContextXml(options);
  }

  async searchTools(query, options = {}) {
    const normalizedQuery = typeof query === "string" ? query.trim() : "";
    const maxResults = normalizePositiveInteger(
      options.maxResults,
      this.xmlRuntimeConfig.progressiveDisclosure?.searchTool?.maxResults ?? 6
    );
    // runtime.search_tools must be able to search hidden tools even when the
    // caller is running under visibility gating (search_only disclosure).
    const baseTools = this.toolRegistry.list(stripVisibilityOptions(options));
    const matches = await resolveToolSearchMatches({
      toolSearchEngine: this.toolSearchEngine,
      tools: baseTools,
      query: normalizedQuery,
      maxResults
    });
    const visibleToolCount = resolveVisibleToolNames(baseTools, options.visibleToolNames).size;

    return {
      query: normalizedQuery,
      totalMatches: matches.length,
      hiddenToolCount: Math.max(0, baseTools.length - visibleToolCount),
      matches
    };
  }
}

function stripVisibilityOptions(options = {}) {
  if (!options || typeof options !== "object" || Array.isArray(options)) {
    return {};
  }
  const { visibleToolNames: _ignored, ...rest } = options;
  return rest;
}

function createToolSearchEngine(options = {}) {
  const toolSearchConfig = normalizeToolSearchConfig(options.toolSearchConfig);
  if (toolSearchConfig.engine !== "v1") {
    return null;
  }

  const embeddingsClient = options.embeddingsClient ?? createToolSearchEmbeddingsClient(toolSearchConfig);
  // The v1 tool-search engine requires embeddings. If embeddings are disabled or
  // unconfigured, the runtime.search_tools binding will be unavailable.
  if (!embeddingsClient) {
    return null;
  }
  const rerankClient = options.rerankClient ?? createToolSearchRerankClient(toolSearchConfig);
  const embeddingsRepository = options.embeddingsRepository ?? createToolSearchEmbeddingsRepository({
    projectRoot: options.projectRoot,
    memoryDir: options.memoryDir,
    toolSearchConfig
  });

  return new ToolSearchEngineV1({
    config: toolSearchConfig.v1,
    embeddingsClient,
    rerankClient,
    embeddingsRepository
  });
}

function createToolSearchEmbeddingsClient(toolSearchConfig) {
  const embeddings = toolSearchConfig?.v1?.embeddings ?? {};
  if (embeddings.enabled !== true) {
    return null;
  }
  if (typeof embeddings.apiKey !== "string" || embeddings.apiKey.trim().length === 0) {
    return null;
  }

  return new OpenAIEmbeddingsClient({
    apiKey: embeddings.apiKey,
    baseURL: embeddings.baseURL,
    model: embeddings.model,
    batchSize: embeddings.batchSize,
    timeoutMs: embeddings.timeoutMs,
    maxRetries: embeddings.maxRetries,
    headers: embeddings.headers
  });
}

function createToolSearchRerankClient(toolSearchConfig) {
  const rerank = toolSearchConfig?.v1?.rerank ?? {};
  if (rerank.enabled !== true) {
    return null;
  }
  if (typeof rerank.baseURL !== "string" || rerank.baseURL.trim().length === 0) {
    return null;
  }

  return new OpenAIRerankClient({
    apiKey: rerank.apiKey,
    baseURL: rerank.baseURL,
    model: rerank.model,
    path: rerank.path,
    timeoutMs: rerank.timeoutMs,
    maxRetries: rerank.maxRetries,
    headers: rerank.headers
  });
}

function createToolSearchEmbeddingsRepository({ projectRoot, memoryDir, toolSearchConfig }) {
  const embeddings = toolSearchConfig?.v1?.embeddings ?? {};
  if (embeddings.enabled !== true) {
    return null;
  }
  if (embeddings.cache?.enabled === false) {
    return null;
  }

  return new ToolEmbeddingsRepository({
    projectRoot,
    memoryDir
  });
}

function normalizeToolSearchConfig(value = {}) {
  const input = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const configuredEngine = input.engine;
  if (configuredEngine !== undefined && configuredEngine !== "v1") {
    throw new Error(`Unsupported xmlRuntime.toolSearch.engine "${configuredEngine}". Expected "v1".`);
  }

  const v1 = input.v1 && typeof input.v1 === "object" && !Array.isArray(input.v1) ? input.v1 : {};

  return {
    engine: "v1",
    v1
  };
}

async function resolveToolSearchMatches({ toolSearchEngine, tools, query, maxResults }) {
  const normalizedQuery = typeof query === "string" ? query.trim() : "";
  if (normalizedQuery.length === 0) {
    return [];
  }

  if (toolSearchEngine && typeof toolSearchEngine.search === "function") {
    const matches = await toolSearchEngine.search(tools, normalizedQuery, { maxResults });
    return matches.map((tool) => serializeToolSearchMatch(tool));
  }

  throw new Error(
    "runtime.search_tools is not configured with a tool-search engine. Configure xmlRuntime.toolSearch.v1.embeddings to enable vector tool search, or disable progressive disclosure."
  );
}

function resolveToolSearchMemoryDir(input = {}) {
  const runtimeConfigMemoryDir = typeof input.runtimeConfig?.memory?.dir === "string"
    ? input.runtimeConfig.memory.dir.trim()
    : "";
  if (runtimeConfigMemoryDir.length > 0) {
    return runtimeConfigMemoryDir;
  }

  const derived = deriveMemoryDirFromService(input.memoryBankService, input.projectRoot)
    ?? deriveMemoryDirFromService(input.sceneMemoryService, input.projectRoot);
  if (derived) {
    return derived;
  }

  return ".memory";
}

function deriveMemoryDirFromService(service, projectRoot) {
  if (!service || typeof service !== "object") {
    return null;
  }
  if (!projectRoot || typeof projectRoot !== "string") {
    return null;
  }

  const repository = service.repository;
  const baseDir = typeof repository?.baseDir === "string" ? repository.baseDir : null;
  if (!baseDir) {
    return null;
  }

  try {
    const root = resolvePath(projectRoot);
    const rel = relative(root, baseDir);
    return rel && rel.length > 0 ? rel : null;
  } catch {
    return null;
  }
}

function createOverlayBindings(options = {}) {
  const bindings = new Map();
  const progressiveDisclosure = options.xmlRuntimeConfig?.progressiveDisclosure ?? {};
  const searchToolConfig = progressiveDisclosure.searchTool ?? {};

  if (searchToolConfig.enabled !== false && typeof options.searchTools === "function") {
    const binding = createRuntimeCatalogSearchToolBinding({
      enabled: true,
      name: searchToolConfig.name,
      defaultMaxResults: searchToolConfig.maxResults,
      searchTools: options.searchTools
    });
    if (binding) {
      bindings.set(binding.name, binding);
    }
  }

  return bindings;
}

function listMergedBindingSummaries(baseTools, overlayBindings) {
  const merged = [
    ...(Array.isArray(baseTools) ? baseTools : []),
    ...[...overlayBindings.values()].map((binding) => binding.summary)
  ];

  return merged.sort((left, right) => left.name.localeCompare(right.name));
}

function applyPromptToolDisclosure(promptContext = {}, options = {}) {
  const allTools = Array.isArray(options.tools) ? options.tools : [];
  const disclosureConfig = normalizeDisclosureConfig(options.progressiveDisclosure);
  const visibleToolNames = resolvePromptVisibleToolNames(allTools, promptContext.toolExposure, disclosureConfig);
  const visibleTools = allTools.filter((tool) => visibleToolNames.has(tool.name));
  const hiddenTools = allTools.filter((tool) => !visibleToolNames.has(tool.name));
  const candidateToolSkills = Array.isArray(promptContext.candidateToolSkills)
    ? promptContext.candidateToolSkills
    : [];
  const filteredCandidateToolSkills = candidateToolSkills.filter(
    (skill) => typeof skill?.name === "string" && visibleToolNames.has(skill.name)
  );

  return {
    ...promptContext,
    tools: visibleTools,
    toolGroups: buildRuntimeToolGroups(visibleTools),
    candidateToolSkills: filteredCandidateToolSkills,
    candidateToolSkillGroups: buildRuntimeSkillGroups(filteredCandidateToolSkills),
    toolCatalog: {
      disclosureEnabled: disclosureConfig.enabled,
      disclosureMode: disclosureConfig.mode,
      searchToolEnabled: disclosureConfig.searchToolEnabled,
      searchToolName: disclosureConfig.searchToolName,
      totalToolCount: allTools.length,
      visibleToolCount: visibleTools.length,
      hiddenToolCount: hiddenTools.length,
      visibleToolNames: [...visibleToolNames],
      hiddenGroups: buildHiddenToolGroups(hiddenTools),
      summary: buildToolCatalogDisclosureSummary({
        disclosureConfig,
        visibleTools,
        hiddenTools
      })
    }
  };
}

function applyContextPlanningDefaults(options = {}, contextPlanningConfig = {}) {
  const toolExposureConfig = contextPlanningConfig?.toolExposure ?? {};
  const memoryRoutingConfig = contextPlanningConfig?.memoryRouting ?? {};

  return {
    ...options,
    maxCandidateToolCount: options.maxCandidateToolCount ?? toolExposureConfig.maxCandidateToolCount,
    maxCandidateSkillTokens: options.maxCandidateSkillTokens ?? toolExposureConfig.maxCandidateSkillTokens,
    maxRenderedToolCount: options.maxRenderedToolCount ?? toolExposureConfig.maxRenderedToolCount,
    maxRenderedBankCount: options.maxRenderedBankCount ?? memoryRoutingConfig.maxRenderedBankCount
  };
}

function normalizeDisclosureConfig(value = {}) {
  const alwaysVisibleTools = new Set(
    (Array.isArray(value.alwaysVisibleTools) ? value.alwaysVisibleTools : [])
      .filter((toolName) => typeof toolName === "string" && toolName.trim().length > 0)
      .map((toolName) => toolName.trim())
  );
  const searchToolEnabled = value.searchTool?.enabled !== false;
  const searchToolName = typeof value.searchTool?.name === "string" && value.searchTool.name.trim().length > 0
    ? value.searchTool.name.trim()
    : null;

  // The disclosure search tool is the escape hatch; ensure it is always visible
  // whenever progressive disclosure is enabled.
  if (searchToolEnabled && searchToolName) {
    alwaysVisibleTools.add(searchToolName);
  }

  return {
    enabled: value.enabled !== false,
    mode: typeof value.mode === "string" && value.mode.length > 0 ? value.mode : "full",
    maxVisibleTools: normalizePositiveInteger(value.maxVisibleTools, 8),
    alwaysVisibleTools,
    searchToolEnabled,
    searchToolName
  };
}

function resolvePromptVisibleToolNames(allTools, toolExposure = {}, disclosureConfig) {
  if (!disclosureConfig.enabled || disclosureConfig.mode === "full") {
    return new Set(allTools.map((tool) => tool.name));
  }

  const allToolNames = new Set(allTools.map((tool) => tool.name));
  const visible = new Set(
    [...disclosureConfig.alwaysVisibleTools].filter((toolName) => allToolNames.has(toolName))
  );
  const prioritized = Array.isArray(toolExposure?.prioritizedToolNames)
    ? toolExposure.prioritizedToolNames.filter((toolName) => allToolNames.has(toolName))
    : [];

  if (disclosureConfig.mode !== "search_only") {
    for (const toolName of prioritized) {
      if (visible.size >= disclosureConfig.maxVisibleTools) {
        break;
      }
      visible.add(toolName);
    }
  }

  if (visible.size === 0) {
    throw new Error("Progressive disclosure resolved an empty visible tool set. Configure alwaysVisibleTools (and keep the search tool visible) or disable disclosure.");
  }

  return visible;
}

function buildHiddenToolGroups(hiddenTools) {
  return buildRuntimeToolGroups(hiddenTools).map((group) => ({
    id: group.id,
    title: group.title,
    count: group.tools.length,
    toolNames: group.tools.slice(0, 4).map((tool) => tool.name)
  }));
}

function buildToolCatalogDisclosureSummary({ disclosureConfig, visibleTools, hiddenTools }) {
  if (!disclosureConfig.enabled || disclosureConfig.mode === "full") {
    return `All ${visibleTools.length} registered tools are visible in the prompt.`;
  }

  const parts = [
    `Visible tools in prompt: ${visibleTools.length}.`,
    `Hidden tools behind progressive disclosure: ${hiddenTools.length}.`
  ];

  if (disclosureConfig.searchToolEnabled && disclosureConfig.searchToolName) {
    parts.push(`Use ${disclosureConfig.searchToolName} to reveal additional tools when the visible set is insufficient.`);
  }

  return parts.join(" ");
}

function resolveVisibleToolNames(allTools, visibleToolNames) {
  const allToolNameSet = new Set(allTools.map((tool) => tool.name));
  return new Set(
    (Array.isArray(visibleToolNames) ? visibleToolNames : [])
      .filter((toolName) => typeof toolName === "string" && allToolNameSet.has(toolName))
  );
}

function normalizePositiveInteger(value, fallback) {
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

function serializeToolSearchMatch(tool = {}) {
  return {
    name: typeof tool.name === "string" ? tool.name : "",
    title: typeof tool.title === "string" ? tool.title : "",
    description: typeof tool.description === "string" ? tool.description : "",
    inputTypeSignature: typeof tool.inputTypeSignature === "string" ? tool.inputTypeSignature : "",
    inputTypeSummary: typeof tool.inputTypeSummary === "string" ? tool.inputTypeSummary : "",
    providerSummary: typeof tool.provider?.summary === "string" ? tool.provider.summary : "provider metadata unavailable",
    contractSummary: typeof tool.contract?.summary === "string" ? tool.contract.summary : "No execution contract declared.",
    intentSummary: typeof tool.intent?.summary === "string" ? tool.intent.summary : "No structured intent declared.",
    requiredInputs: Array.isArray(tool.requiredInputs) ? tool.requiredInputs : [],
    optionalInputs: Array.isArray(tool.optionalInputs) ? tool.optionalInputs : [],
    whenToUse: Array.isArray(tool.whenToUse) ? tool.whenToUse : [],
    whenNotToUse: Array.isArray(tool.whenNotToUse) ? tool.whenNotToUse : [],
    successCriteria: Array.isArray(tool.successCriteria) ? tool.successCriteria : []
  };
}

function resolveVisibleToolNameSet(input) {
  if (input instanceof Set) {
    return input;
  }

  if (Array.isArray(input)) {
    return new Set(
      input
        .filter((name) => typeof name === "string" && name.trim().length > 0)
        .map((name) => name.trim())
    );
  }

  return null;
}

function ensureVisibleToolSkills(promptContext = {}, options = {}) {
  const existing = Array.isArray(promptContext.candidateToolSkills)
    ? promptContext.candidateToolSkills
    : [];
  if (existing.length > 0) {
    return promptContext;
  }

  const visibleToolNames = Array.isArray(promptContext.toolCatalog?.visibleToolNames)
    ? promptContext.toolCatalog.visibleToolNames
    : [];
  if (visibleToolNames.length === 0 || typeof options.listSkillPrompts !== "function") {
    return promptContext;
  }

  const skillPrompts = options.listSkillPrompts(visibleToolNames);
  const budget = Number.isFinite(options.maxSkillTokens) ? options.maxSkillTokens : null;
  const selected = [];
  let totalCost = 0;

  for (const skill of Array.isArray(skillPrompts) ? skillPrompts : []) {
    const cost = Math.max(1, estimateToolSkillTokens(skill));
    if (budget !== null && selected.length > 0 && totalCost + cost > budget) {
      continue;
    }
    selected.push(skill);
    totalCost += cost;
  }

  return {
    ...promptContext,
    candidateToolSkills: selected,
    candidateToolSkillGroups: buildRuntimeSkillGroups(selected)
  };
}
