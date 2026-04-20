import { resolve } from "node:path";

import { MemoryBankService } from "../memoryBanks/MemoryBankService.js";
import {
  McpServerRegistry,
  McpSessionManager,
  McpToolDiscoveryService,
  McpTransportRegistry
} from "../mcp/index.js";
import { loadPluginRegistry } from "../pluginRegistry/index.js";
import { buildRuntimeSystemPromptStack } from "../prompts/index.js";
import {
  RuntimeSessionEngine,
  ModelExecutionStrategyResolver,
  ModelPlanPrefillResolver,
  ModelTurnDirectiveResolver,
  XmlRuntimeDecisionResolver,
  buildRuntimeDecisionStagePrompt
} from "../runtimeKernel/index.js";
import { loadRuntimeConfig } from "../shared/RuntimeConfig.js";
import { SceneMemoryService } from "../spatialMemory/SceneMemoryService.js";
import { createMemoryRuntimeTools, createSceneRuntimeTools } from "../runtimeTools/index.js";
import { OpenAIChatClient } from "./OpenAIChatClient.js";
import { OpenAIEmbeddingsClient } from "./OpenAIEmbeddingsClient.js";
import { OpenAIRerankClient } from "./OpenAIRerankClient.js";
import {
  buildPlanningFollowUpXml,
  buildToolExecutionFollowUpXml
} from "./RuntimeXmlBuilders.js";
import { RuntimeToolCatalog } from "./RuntimeToolCatalog.js";

export class XmlSkillRuntime {
  constructor(options) {
    this.projectRoot = options.projectRoot;
    this.runtimeConfig = options.runtimeConfig;
    this.pluginRegistry = options.pluginRegistry;
    this.sceneMemoryService = options.sceneMemoryService;
    this.memoryBankService = options.memoryBankService;
    this.mcpServerRegistry = options.mcpServerRegistry ?? null;
    this.mcpSessionManager = options.mcpSessionManager ?? null;
    this.mcpDiscoveryService = options.mcpDiscoveryService ?? null;
    this.toolCatalog = options.toolCatalog;
    this.chatClient = options.chatClient;
    this.executionStrategyResolver = options.executionStrategyResolver ?? null;
    this.planPrefillResolver = options.planPrefillResolver ?? null;
    this.turnDirectiveResolver = options.turnDirectiveResolver ?? null;
    this.decisionResolver = options.decisionResolver
      ?? options.decisionValidator
      ?? new XmlRuntimeDecisionResolver({
      projectRoot: this.projectRoot,
      toolCatalog: this.toolCatalog,
      defaultMaxRepairAttempts: this.runtimeConfig.xmlRuntime?.maxRepairAttempts,
      decisionStages: this.runtimeConfig.xmlRuntime?.decisionStages,
      decisionModes: this.runtimeConfig.xmlRuntime?.decisionModes
    });
    this.sessionEngine = options.sessionEngine ?? new RuntimeSessionEngine({
      toolCatalog: this.toolCatalog,
      decisionResolver: this.decisionResolver,
      defaultSessionId: this.runtimeConfig.memory.defaultSessionId,
      defaultMaxToolRounds: this.runtimeConfig.xmlRuntime?.maxToolRounds,
      defaultMaxPlanRounds: this.runtimeConfig.xmlRuntime?.maxPlanRounds,
      allowParallelToolCalls: this.runtimeConfig.xmlRuntime?.parallelToolCalls?.enabled,
      decisionStages: this.runtimeConfig.xmlRuntime?.decisionStages,
      turnDirectiveResolver: this.turnDirectiveResolver,
      generateModelTurn: (phase, messages, runOptions) => this.generateModelTurn(phase, messages, runOptions),
      buildDecisionStagePrompt: (input) => buildRuntimeDecisionStagePrompt({
        ...input,
        projectRoot: this.projectRoot
      }),
      buildToolExecutionFollowUpXml: (input) => buildToolExecutionFollowUpXml({
        ...input,
        projectRoot: this.projectRoot,
        xmlRuntime: this.runtimeConfig.xmlRuntime
      }),
      buildPlanningFollowUpXml: (input) => buildPlanningFollowUpXml({
        ...input,
        projectRoot: this.projectRoot,
        xmlRuntime: this.runtimeConfig.xmlRuntime
      })
    });
  }

  static async create(options = {}) {
    const projectRoot = resolve(options.projectRoot ?? process.cwd());
    const runtimeConfig = options.runtimeConfig ?? loadRuntimeConfig(projectRoot);
    const chatClient = options.chatClient ?? new OpenAIChatClient(runtimeConfig.openai);
    const chatClientInjected = Boolean(options.chatClient);
    const pluginRegistry = options.pluginRegistry ?? await loadPluginRegistry({
      projectRoot,
      outputsDir: options.outputsDir,
      outputServer: options.outputServer
    });
    const sceneMemoryService = options.sceneMemoryService ?? SceneMemoryService.create({
      projectRoot,
      memoryDir: runtimeConfig.memory.dir,
      defaultSessionId: runtimeConfig.memory.defaultSessionId,
      snapshotOnWrite: runtimeConfig.memory.snapshots,
      timeZone: runtimeConfig.timeZone
    });
    const memoryBankService = options.memoryBankService ?? MemoryBankService.create({
      projectRoot,
      memoryDir: runtimeConfig.memory.dir,
      defaultSessionId: runtimeConfig.memory.defaultSessionId,
      snapshotOnWrite: runtimeConfig.memory.snapshots,
      timeZone: runtimeConfig.timeZone,
      searchConfig: runtimeConfig.memory?.search,
      embeddingsClient: createMemoryEmbeddingsClient(runtimeConfig.memory?.search),
      rerankClient: createMemoryRerankClient(runtimeConfig.memory?.search)
    });
    const mcpServerRegistry = options.mcpServerRegistry ?? new McpServerRegistry({
      runtimeConfig: runtimeConfig.mcp ?? {}
    });
    const mcpTransportRegistry = options.mcpTransportRegistry ?? new McpTransportRegistry({
      factories: options.mcpTransportFactories
    });
    const mcpSessionManager = options.mcpSessionManager ?? new McpSessionManager({
      projectRoot,
      serverRegistry: mcpServerRegistry,
      transportRegistry: mcpTransportRegistry,
      clientInfo: runtimeConfig.mcp?.clientInfo,
      initializeConfig: runtimeConfig.mcp?.initialize,
      maxSessionIdleMs: runtimeConfig.mcp?.maxSessionIdleMs,
      inMemoryHandler: options.mcpInMemoryHandler
    });
    const mcpDiscoveryService = options.mcpDiscoveryService ?? new McpToolDiscoveryService({
      serverRegistry: mcpServerRegistry,
      sessionManager: mcpSessionManager
    });

    const executionStrategyResolverConfig = runtimeConfig.xmlRuntime?.executionStrategy?.resolver ?? {};
    const planPrefillResolverConfig = runtimeConfig.xmlRuntime?.executionStrategy?.workflow?.planPrefill ?? {};
    const turnDirectiveResolverConfig = runtimeConfig.xmlRuntime?.turnDirective ?? {};

    const executionStrategyChatClient = options.executionStrategyChatClient
      ?? (chatClientInjected
        ? chatClient
        : executionStrategyResolverConfig.type === "model_subagent"
          ? new OpenAIChatClient(executionStrategyResolverConfig.llm)
          : null);
    const planPrefillChatClient = options.planPrefillChatClient
      ?? (chatClientInjected
        ? chatClient
        : planPrefillResolverConfig.enabled === true
          ? new OpenAIChatClient(planPrefillResolverConfig.llm)
          : null);
    const turnDirectiveChatClient = options.turnDirectiveChatClient
      ?? (chatClientInjected
        ? chatClient
        : turnDirectiveResolverConfig.type === "model_subagent"
          ? new OpenAIChatClient(turnDirectiveResolverConfig.llm)
          : null);
    const executionStrategyResolver = options.executionStrategyResolver
      ?? createExecutionStrategyResolver({
        projectRoot,
        runtimeConfig,
        chatClient: executionStrategyChatClient
      });
    const planPrefillResolver = options.planPrefillResolver
      ?? createPlanPrefillResolver({
        projectRoot,
        runtimeConfig,
        chatClient: planPrefillChatClient
      });
    const turnDirectiveResolver = options.turnDirectiveResolver
      ?? createTurnDirectiveResolver({
        projectRoot,
        runtimeConfig,
        chatClient: turnDirectiveChatClient
      });
    const toolCatalog = options.toolCatalog ?? new RuntimeToolCatalog({
      pluginRegistry,
      sceneMemoryService,
      memoryBankService,
      runtimeConfig,
      xmlRuntimeConfig: runtimeConfig.xmlRuntime,
      providers: options.providers ?? options.toolProviders,
      additionalProviders: options.additionalProviders,
      executionStrategyResolver,
      mcpServerRegistry,
      mcpSessionManager,
      mcpDiscoveryService,
      toolSearchEngine: options.toolSearchEngine,
      toolSearchEmbeddingsClient: options.toolSearchEmbeddingsClient,
      toolSearchRerankClient: options.toolSearchRerankClient,
      toolSearchEmbeddingsRepository: options.toolSearchEmbeddingsRepository,
      builtinTools: [
        ...createSceneRuntimeTools(sceneMemoryService),
        ...createMemoryRuntimeTools(memoryBankService)
      ]
    });

    return new XmlSkillRuntime({
      projectRoot,
      runtimeConfig,
      pluginRegistry,
      sceneMemoryService,
      memoryBankService,
      mcpServerRegistry,
      mcpSessionManager,
      mcpDiscoveryService,
      toolCatalog,
      chatClient,
      executionStrategyResolver,
      planPrefillResolver,
      turnDirectiveResolver,
      decisionResolver: options.decisionResolver,
      decisionValidator: options.decisionValidator,
      sessionEngine: options.sessionEngine
    });
  }

  async run(userInput, options = {}) {
    if (typeof userInput !== "string" || userInput.trim().length === 0) {
      throw new Error("XmlSkillRuntime.run requires a non-empty user input string.");
    }

    const promptContext = await this.buildPromptContext(userInput, options);
    const systemPrompt = buildRuntimeSystemPromptStack(promptContext, {
      projectRoot: this.projectRoot
    }).prompt;
    const planPrefillConfig = this.runtimeConfig.xmlRuntime?.executionStrategy?.workflow?.planPrefill ?? {};
    const maxPlanRounds = Number.isInteger(options.maxPlanRounds)
      ? options.maxPlanRounds
      : this.runtimeConfig.xmlRuntime?.maxPlanRounds;
    const shouldPrefillPlan = planPrefillConfig.enabled === true
      && maxPlanRounds > 0
      && promptContext.executionStrategy?.prefillPlan === true;
    const prefillPlan = shouldPrefillPlan
      ? await this.resolvePrefilledPlan(userInput, promptContext, {
        ...options,
        planPrefillConfig
      })
      : null;
    return this.sessionEngine.run({
      userInput,
      systemPrompt,
      ...(prefillPlan ? { prefillPlan } : {}),
      options: {
        ...options,
        projectRoot: this.projectRoot,
        xmlRuntime: this.runtimeConfig.xmlRuntime,
        executionStrategy: promptContext.executionStrategy
      }
    });
  }

  async resolvePrefilledPlan(userInput, promptContext = {}, options = {}) {
    if (!this.planPrefillResolver || typeof this.planPrefillResolver.resolve !== "function") {
      throw new Error("Plan prefill is enabled but no planPrefillResolver is configured.");
    }

    const planPrefillConfig = options.planPrefillConfig ?? {};
    const planPrefillLlm = planPrefillConfig.llm ?? {};
    const resolved = await this.planPrefillResolver.resolve({
      userInput,
      executionStrategy: promptContext.executionStrategy,
      toolExposure: promptContext.toolExposure,
      memoryRouting: promptContext.memoryRouting,
      mcpContext: promptContext.mcpContext,
      model: planPrefillConfig.model ?? planPrefillLlm.model,
      temperature: planPrefillConfig.temperature ?? planPrefillLlm.temperature,
      maxOutputTokens: planPrefillConfig.maxOutputTokens ?? planPrefillLlm.maxOutputTokens,
      maxRepairAttempts: planPrefillConfig.maxRepairAttempts,
      signal: options.signal,
      onEvent: options.onEvent
    });

    return {
      plan: resolved.plan,
      planXml: resolved.rawXml
    };
  }

  async buildPromptContext(userInputOrOptions = {}, maybeOptions = {}) {
    const userInput = typeof userInputOrOptions === "string" ? userInputOrOptions : null;
    const options = userInput
      ? maybeOptions
      : userInputOrOptions ?? {};

    return this.toolCatalog.buildSystemPromptContext({
      ...options,
      userInput,
      sessionId: options.sessionId ?? this.runtimeConfig.memory.defaultSessionId
    });
  }

  async buildSystemPrompt(userInputOrOptions = {}, maybeOptions = {}) {
    const promptContext = await this.buildPromptContext(userInputOrOptions, maybeOptions);

    return buildRuntimeSystemPromptStack(promptContext, {
      projectRoot: this.projectRoot
    }).prompt;
  }

  async generateModelTurn(phase, messages, options = {}) {
    return this.chatClient.generateText({
      messages,
      phase,
      model: options.model,
      temperature: options.temperature,
      maxOutputTokens: options.maxOutputTokens,
      signal: options.signal,
      onEvent: (event) => {
        emitEvent(options.onEvent, {
          ...event,
          phase,
          source: "model"
        });
      }
    });
  }

  async close() {
    if (typeof this.mcpSessionManager?.disposeAll === "function") {
      await this.mcpSessionManager.disposeAll();
    }
  }
}

function emitEvent(handler, event) {
  if (typeof handler === "function") {
    handler(event);
  }
}

function createExecutionStrategyResolver(input = {}) {
  const resolverConfig = input.runtimeConfig?.xmlRuntime?.executionStrategy?.resolver ?? {};

  if (resolverConfig.type !== "model_subagent") {
    return null;
  }

  if (!input.chatClient || typeof input.chatClient.generateText !== "function") {
    throw new Error("Execution strategy sub-agent is enabled but no chatClient is configured.");
  }

  const llm = resolverConfig.llm ?? {};

  return new ModelExecutionStrategyResolver({
    projectRoot: input.projectRoot,
    chatClient: input.chatClient,
    model: resolverConfig.model ?? llm.model,
    temperature: resolverConfig.temperature ?? llm.temperature,
    maxOutputTokens: resolverConfig.maxOutputTokens ?? llm.maxOutputTokens,
    maxRepairAttempts: resolverConfig.maxRepairAttempts,
    systemPrompt: resolverConfig.systemPrompt
  });
}

function createPlanPrefillResolver(input = {}) {
  const resolverConfig = input.runtimeConfig?.xmlRuntime?.executionStrategy?.workflow?.planPrefill ?? {};

  if (resolverConfig.enabled !== true) {
    return null;
  }

  if (!input.chatClient || typeof input.chatClient.generateText !== "function") {
    throw new Error("Plan prefill sub-agent is enabled but no chatClient is configured.");
  }

  const llm = resolverConfig.llm ?? {};

  return new ModelPlanPrefillResolver({
    projectRoot: input.projectRoot,
    chatClient: input.chatClient,
    model: resolverConfig.model ?? llm.model,
    temperature: resolverConfig.temperature ?? llm.temperature,
    maxOutputTokens: resolverConfig.maxOutputTokens ?? llm.maxOutputTokens,
    maxRepairAttempts: resolverConfig.maxRepairAttempts,
    systemPrompt: resolverConfig.systemPrompt
  });
}

function createTurnDirectiveResolver(input = {}) {
  const resolverConfig = input.runtimeConfig?.xmlRuntime?.turnDirective ?? {};

  if (resolverConfig.type !== "model_subagent") {
    return null;
  }

  if (!input.chatClient || typeof input.chatClient.generateText !== "function") {
    throw new Error("Turn directive sub-agent is enabled but no chatClient is configured.");
  }

  const llm = resolverConfig.llm ?? {};

  return new ModelTurnDirectiveResolver({
    projectRoot: input.projectRoot,
    chatClient: input.chatClient,
    model: resolverConfig.model ?? llm.model,
    temperature: resolverConfig.temperature ?? llm.temperature,
    maxOutputTokens: resolverConfig.maxOutputTokens ?? llm.maxOutputTokens,
    maxRepairAttempts: resolverConfig.maxRepairAttempts,
    systemPrompt: resolverConfig.systemPrompt
  });
}

function createMemoryEmbeddingsClient(searchConfig) {
  const engine = searchConfig?.engine ?? "v1";
  if (engine !== "v1") {
    return null;
  }

  const embeddings = searchConfig?.v1?.embeddings ?? {};
  if (embeddings.enabled !== true) {
    return null;
  }
  if (typeof embeddings.apiKey !== "string" || embeddings.apiKey.trim().length === 0) {
    return null;
  }
  if (typeof embeddings.baseURL !== "string" || embeddings.baseURL.trim().length === 0) {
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

function createMemoryRerankClient(searchConfig) {
  const engine = searchConfig?.engine ?? "v1";
  if (engine !== "v1") {
    return null;
  }

  const rerank = searchConfig?.v1?.rerank ?? {};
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
