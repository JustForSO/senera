import { buildRuntimeSkillGroups, buildRuntimeToolGroups } from "../../runtimeTools/index.js";
import { buildSharedContextXmlEnvelope } from "../renderers/RuntimeContextXmlRenderer.js";
import { RuntimeContextProviderRegistry } from "../providers/RuntimeContextProviderRegistry.js";
import { createRuntimeExecutionStrategy } from "../contracts/ExecutionStrategy.js";

const DEFAULT_EMPTY_MEMORY_SUMMARY = "Shared structured memory is available but no active scene or memory-bank state is loaded yet.";
const DEFAULT_EMPTY_TOOL_EXPOSURE_SUMMARY = "Tool exposure is deferred. Use the runtime tool search capability to reveal additional tools when needed.";

export class RuntimeContextPlanner {
  constructor(options) {
    this.pluginRegistry = options.pluginRegistry;
    this.sceneMemoryService = options.sceneMemoryService ?? null;
    this.memoryBankService = options.memoryBankService ?? null;
    this.toolRegistry = options.toolRegistry;
    this.mcpContextService = options.mcpContextService ?? null;
    this.executionStrategyResolver = options.executionStrategyResolver ?? null;
    this.contextProviderRegistry = options.contextProviderRegistry ?? new RuntimeContextProviderRegistry();
  }

  async plan(options = {}) {
    if (typeof this.toolRegistry?.refresh === "function") {
      await this.toolRegistry.refresh(options);
    }
    const sceneContext = options.sceneContext ?? await this.buildSceneContext(options);
    const memoryBankContext = options.memoryBankContext ?? await this.buildMemoryBankContext(options);
    const tools = options.tools ?? this.toolRegistry.list(options);
    const memoryRouting = normalizeMemoryRoutingPlan(
      options.memoryRouting ?? createDeferredMemoryRoutingPlan({
        request: options.userInput,
        memoryBankContext,
        maxRenderedBankCount: options.maxRenderedBankCount
      }),
      {
        request: options.userInput,
        memoryBankContext,
        maxRenderedBankCount: options.maxRenderedBankCount
      }
    );
    const toolExposure = options.toolExposure ?? {
      request: typeof options.userInput === "string" ? options.userInput : "",
      prioritizedToolNames: [],
      scoredTools: [],
      candidateToolSkills: [],
      maxRenderedToolCount: options.maxRenderedToolCount,
      summary: DEFAULT_EMPTY_TOOL_EXPOSURE_SUMMARY
    };
    const mcpContext = options.mcpContext ?? await this.buildMcpContext(options);
    const executionStrategy = options.executionStrategy ?? await resolveExecutionStrategy(
      this.executionStrategyResolver,
      {
      userInput: options.userInput,
      request: options.userInput,
      tools,
      toolExposure,
      memoryRouting,
      mcpContext
      }
    );
    const candidateToolSkills = options.candidateToolSkills ?? toolExposure.candidateToolSkills;
    const toolGroups = options.toolGroups ?? buildRuntimeToolGroups(tools);
    const candidateToolSkillGroups = options.candidateToolSkillGroups ?? buildRuntimeSkillGroups(candidateToolSkills);
    const contextFragments = options.contextFragments ?? await this.contextProviderRegistry.buildFragments({
      ...options,
      sceneContext,
      memoryBankContext,
      memoryRouting,
      toolExposure,
      mcpContext,
      executionStrategy
    });

    return {
      sceneContext,
      memoryBankContext,
      memoryRouting,
      toolExposure,
      mcpContext,
      executionStrategy,
      contextFragments,
      promptContext: {
        timeZone: options.timeZone ?? this.pluginRegistry.runtimeContext.timeZone,
        outputServer: options.outputServer ?? this.pluginRegistry.runtimeContext.outputServer,
        tools,
        toolGroups,
        candidateToolSkills,
        candidateToolSkillGroups,
        memorySummary: buildCombinedMemorySummary({
          sceneContext,
          memoryBankContext,
          memoryRouting
        }),
        activeSessionId: sceneContext?.session?.sessionId
          ?? memoryBankContext?.session?.sessionId
          ?? options.sessionId
          ?? "default",
        memoryRouting,
        toolExposure,
        mcpContext,
        executionStrategy
      }
    };
  }

  async buildSceneContext(options = {}) {
    return this.sceneMemoryService?.buildRuntimeContext(options) ?? {
      session: {
        sessionId: options.sessionId ?? "default",
        sceneIds: [],
        updatedAt: new Date().toISOString(),
        timeZone: "UTC"
      },
      activeScene: null,
      summary: DEFAULT_EMPTY_MEMORY_SUMMARY
    };
  }

  async buildMemoryBankContext(options = {}) {
    return this.memoryBankService?.buildRuntimeContext(options) ?? {
      session: {
        sessionId: options.sessionId ?? "default",
        bankIds: [],
        recentEntries: [],
        updatedAt: new Date().toISOString(),
        timeZone: "UTC"
      },
      banks: [],
      activeBank: null,
      recentEntries: [],
      summary: "No shared memory-bank context is available."
    };
  }

  async buildMcpContext(options = {}) {
    if (!this.mcpContextService || typeof this.mcpContextService.discoverContext !== "function") {
      return {
        enabled: false,
        serverCount: 0,
        servers: [],
        summary: "No MCP servers are connected."
      };
    }

    const discovered = await this.mcpContextService.discoverContext(options);
    const servers = discovered.map((item) => normalizeMcpServerContext(item));

    return {
      enabled: servers.length > 0,
      serverCount: servers.length,
      servers,
      summary: buildMcpContextSummary(servers)
    };
  }

  async buildSharedContextXml(options = {}) {
    const plan = await this.plan(options);
    return buildSharedContextXmlEnvelope({
      summary: options.summary,
      fragments: plan.contextFragments,
      channel: options.channel ?? "follow_up"
    });
  }

  async buildSceneContextXml(options = {}) {
    const sceneContext = options.sceneContext ?? await this.buildSceneContext(options);
    const fragment = await this.contextProviderRegistry.buildFragment("scene_context", {
      ...options,
      sceneContext
    });
    return fragment?.xml ?? "";
  }

  async buildMemoryBankContextXml(options = {}) {
    const memoryBankContext = options.memoryBankContext ?? await this.buildMemoryBankContext(options);
    const fragment = await this.contextProviderRegistry.buildFragment("memory_bank_context", {
      ...options,
      memoryBankContext
    });
    return fragment?.xml ?? "";
  }
}

async function resolveExecutionStrategy(resolver, options = {}) {
  if (resolver && typeof resolver.resolve === "function") {
    return createRuntimeExecutionStrategy(await resolver.resolve(options));
  }

  if (resolver && typeof resolver.plan === "function") {
    return createRuntimeExecutionStrategy(resolver.plan(options));
  }

  return createRuntimeExecutionStrategy();
}

export function buildCombinedMemorySummary(input = {}) {
  const parts = [
    input.sceneContext?.summary,
    input.memoryBankContext?.summary
  ].filter((value) => typeof value === "string" && value.trim().length > 0);

  return parts.length > 0 ? parts.join(" ") : DEFAULT_EMPTY_MEMORY_SUMMARY;
}

function createDeferredMemoryRoutingPlan(input = {}) {
  const memoryBankContext = input.memoryBankContext ?? {};
  const activeBankId = memoryBankContext?.activeBank?.bankId
    ?? memoryBankContext?.session?.activeBankId
    ?? null;

  return {
    request: typeof input.request === "string" ? input.request : "",
    requestFocus: "general",
    activeBankId,
    primaryBankId: null,
    primaryBankTitle: null,
    candidateBankIds: [],
    scoredBanks: [],
    maxRenderedBankCount: input.maxRenderedBankCount,
    summary: "",
    rationale: []
  };
}

function normalizeMemoryRoutingPlan(value, defaults = {}) {
  const input = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const memoryBankContext = defaults.memoryBankContext ?? {};
  const activeBankIdFallback = memoryBankContext?.activeBank?.bankId
    ?? memoryBankContext?.session?.activeBankId
    ?? null;

  return {
    request: typeof input.request === "string"
      ? input.request
      : typeof defaults.request === "string"
        ? defaults.request
        : "",
    requestFocus: typeof input.requestFocus === "string" && input.requestFocus.trim().length > 0
      ? input.requestFocus.trim()
      : "general",
    activeBankId: typeof input.activeBankId === "string" && input.activeBankId.trim().length > 0
      ? input.activeBankId.trim()
      : activeBankIdFallback,
    primaryBankId: typeof input.primaryBankId === "string" && input.primaryBankId.trim().length > 0
      ? input.primaryBankId.trim()
      : null,
    primaryBankTitle: typeof input.primaryBankTitle === "string" && input.primaryBankTitle.trim().length > 0
      ? input.primaryBankTitle.trim()
      : null,
    candidateBankIds: Array.isArray(input.candidateBankIds) ? input.candidateBankIds : [],
    scoredBanks: Array.isArray(input.scoredBanks) ? input.scoredBanks : [],
    maxRenderedBankCount: Number.isInteger(input.maxRenderedBankCount)
      ? input.maxRenderedBankCount
      : defaults.maxRenderedBankCount,
    summary: typeof input.summary === "string" ? input.summary : "",
    rationale: Array.isArray(input.rationale) ? input.rationale : []
  };
}

function normalizeMcpServerContext(input = {}) {
  const capabilities = input.capabilities ?? {};
  const tools = (Array.isArray(input.tools) ? input.tools : [])
    .map((tool) => ({
      name: typeof tool?.name === "string" ? tool.name : "",
      title: typeof tool?.title === "string" && tool.title.length > 0 ? tool.title : (typeof tool?.name === "string" ? tool.name : ""),
      description: typeof tool?.description === "string" ? tool.description : ""
    }))
    .filter((tool) => tool.name.length > 0);
  const resources = (Array.isArray(input.resources) ? input.resources : [])
    .map((resource) => ({
      uri: typeof resource?.uri === "string" ? resource.uri : "",
      name: typeof resource?.name === "string" && resource.name.length > 0
        ? resource.name
        : typeof resource?.title === "string" && resource.title.length > 0
          ? resource.title
          : (typeof resource?.uri === "string" ? resource.uri : ""),
      mimeType: typeof resource?.mimeType === "string" ? resource.mimeType : null
    }))
    .filter((resource) => resource.uri.length > 0);
  const prompts = (Array.isArray(input.prompts) ? input.prompts : [])
    .map((prompt) => ({
      name: typeof prompt?.name === "string" ? prompt.name : "",
      description: typeof prompt?.description === "string" ? prompt.description : "",
      argumentNames: Array.isArray(prompt?.arguments)
        ? prompt.arguments
          .map((argument) => (typeof argument?.name === "string" ? argument.name : ""))
          .filter((name) => name.length > 0)
        : []
    }))
    .filter((prompt) => prompt.name.length > 0);

  return {
    serverId: input.server?.serverId ?? "mcp",
    title: input.server?.title ?? input.server?.serverId ?? "MCP Server",
    transport: input.server?.transport?.type ?? "unknown",
    serverInfo: {
      name: typeof input.serverInfo?.name === "string" ? input.serverInfo.name : null,
      version: typeof input.serverInfo?.version === "string" ? input.serverInfo.version : null
    },
    capabilities: {
      tools: Boolean(capabilities.tools) || tools.length > 0,
      resources: Boolean(capabilities.resources) || resources.length > 0,
      prompts: Boolean(capabilities.prompts) || prompts.length > 0,
      sampling: Boolean(capabilities.sampling)
    },
    tools,
    resources,
    prompts
  };
}

function buildMcpContextSummary(servers) {
  if (!Array.isArray(servers) || servers.length === 0) {
    return "No MCP servers are connected.";
  }

  const parts = servers.map((server) => `${server.serverId} (tools ${server.tools.length}, resources ${server.resources.length}, prompts ${server.prompts.length})`);
  return `Connected MCP servers: ${parts.join("; ")}.`;
}
