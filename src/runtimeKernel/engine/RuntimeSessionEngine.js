import {
  createRuntimeDecisionStageCatalog,
  resolveRuntimeDecisionStage
} from "../contracts/RuntimeDecisionStage.js";
import { buildTurnDirectiveContextXml } from "../renderers/RuntimeContextXmlRenderer.js";
import { buildRuntimeVisibleToolsContextPrompt } from "../policies/VisibleToolsContextPolicy.js";
import { resolveSearchToolName as resolveSearchToolNameFromConfig } from "../../shared/XmlRuntimeConfigUtils.js";

export const DEFAULT_MAX_TOOL_ROUNDS = 4;
export const DEFAULT_MAX_PLAN_ROUNDS = 1;

export class RuntimeSessionEngine {
  constructor(options) {
    this.toolCatalog = options.toolCatalog;
    this.decisionResolver = options.decisionResolver ?? options.decisionValidator;
    this.defaultSessionId = options.defaultSessionId ?? "default";
    this.defaultMaxToolRounds = options.defaultMaxToolRounds ?? DEFAULT_MAX_TOOL_ROUNDS;
    this.defaultMaxPlanRounds = options.defaultMaxPlanRounds ?? DEFAULT_MAX_PLAN_ROUNDS;
    this.allowParallelToolCalls = options.allowParallelToolCalls !== false;
    this.turnDirectiveResolver = options.turnDirectiveResolver ?? null;
    this.buildVisibleToolsContextPrompt = options.buildVisibleToolsContextPrompt ?? null;
    this.generateModelTurn = options.generateModelTurn;
    this.buildToolExecutionFollowUpXml = options.buildToolExecutionFollowUpXml;
    this.buildPlanningFollowUpXml = options.buildPlanningFollowUpXml;
    this.buildDecisionStagePrompt = options.buildDecisionStagePrompt;
    this.decisionStages = createRuntimeDecisionStageCatalog(options.decisionStages);
  }

  async run(input = {}) {
    const userInput = String(input.userInput ?? "");
    const systemPrompt = String(input.systemPrompt ?? "");
    const prefillPlan = input.prefillPlan ?? null;
    const options = input.options ?? {};
    const sessionId = options.sessionId ?? this.defaultSessionId;
    let conversationMessages = buildConversationMessages(options.history, userInput);
    const modelTurns = [];
    const executedPlans = [];
    const executedToolCalls = [];
    const executedToolResults = [];
    const usedToolCallIds = new Set();
    const maxToolRounds = options.maxToolRounds ?? this.defaultMaxToolRounds;
    const maxPlanRounds = options.maxPlanRounds ?? this.defaultMaxPlanRounds;
    const toolVisibility = createRuntimeToolVisibilityState(options.xmlRuntime?.progressiveDisclosure);
    let decisionRound = 0;
    let toolRound = 0;
    let planRound = 0;
    let resolvedExecutionStrategy = options.executionStrategy ?? null;
    let currentStageName = resolveRuntimeDecisionStage(this.decisionStages, options.initialDecisionStage).name;
    let latestPlanXml = null;
    let latestToolResults = null;

    if (prefillPlan && maxPlanRounds > 0) {
      const planXml = typeof prefillPlan.planXml === "string" && prefillPlan.planXml.trim().length > 0
        ? prefillPlan.planXml
        : typeof prefillPlan.rawXml === "string" && prefillPlan.rawXml.trim().length > 0
          ? prefillPlan.rawXml
          : "";
      if (planXml.length === 0) {
        throw new Error("RuntimeSessionEngine received prefillPlan without a planXml/rawXml payload.");
      }

      const initialStage = resolveRuntimeDecisionStage(this.decisionStages, currentStageName);
      const followUpContext = await this.buildFollowUpContext({
        userInput,
        sessionId,
        executionStrategy: resolvedExecutionStrategy
      });
      resolvedExecutionStrategy = followUpContext.contextPlan?.executionStrategy ?? resolvedExecutionStrategy;

      planRound += 1;
      executedPlans.push({
        ...(prefillPlan.plan ?? {}),
        round: planRound
      });
      latestPlanXml = planXml;
      conversationMessages = [
        ...conversationMessages,
        {
          role: "assistant",
          content: planXml
        },
        {
          role: "user",
          content: this.buildPlanningFollowUpXml({
            originalUserRequest: userInput,
            plan: prefillPlan.plan,
            planXml,
            sharedContextXml: followUpContext.sharedContextXml,
            memoryRouting: followUpContext.contextPlan?.memoryRouting,
            executionStrategy: followUpContext.contextPlan?.executionStrategy
          })
        }
      ];
      currentStageName = initialStage.transitions.afterPlanStage ?? initialStage.name;
    }

    while (toolRound < maxToolRounds) {
      decisionRound += 1;
      const currentStage = resolveRuntimeDecisionStage(this.decisionStages, currentStageName);
      const followUpContext = await this.buildFollowUpContext({
        userInput,
        sessionId,
        executionStrategy: resolvedExecutionStrategy
      });
      resolvedExecutionStrategy = followUpContext.contextPlan?.executionStrategy ?? resolvedExecutionStrategy;

      let effectiveStage = currentStage;
      let effectiveDecisionStages = this.decisionStages;
      let turnDirectiveContextXml = null;

      if (this.turnDirectiveResolver && typeof this.turnDirectiveResolver.resolve === "function") {
        const directive = await this.turnDirectiveResolver.resolve({
          userInput,
          sessionId,
          stage: currentStage,
          latestPlanXml,
          latestToolResults,
          sharedContextXml: followUpContext.sharedContextXml,
          memoryRouting: followUpContext.contextPlan?.memoryRouting,
          executionStrategy: followUpContext.contextPlan?.executionStrategy,
          toolExposure: followUpContext.contextPlan?.toolExposure,
          mcpContext: followUpContext.contextPlan?.mcpContext,
          signal: options.signal,
          onEvent: options.onEvent
        });

        if (Array.isArray(directive?.allowedKinds) && directive.allowedKinds.length > 0) {
          effectiveStage = {
            ...currentStage,
            allowedKinds: [...directive.allowedKinds]
          };
          effectiveDecisionStages = overrideStageAllowedKinds(
            this.decisionStages,
            currentStage.name,
            directive.allowedKinds
          );
        }

        turnDirectiveContextXml = buildTurnDirectiveContextXml(directive ?? {});
      }

      const toolOptions = toolVisibility.enabled
        ? {
          ...options,
          visibleToolNames: toolVisibility.listVisibleToolNames()
        }
        : options;

      const extraSystemMessages = [];
      if (turnDirectiveContextXml) {
        extraSystemMessages.push(turnDirectiveContextXml);
      }

      const visibleToolsContextConfig = options.xmlRuntime?.progressiveDisclosure?.visibleToolsContext ?? {};
      const shouldInjectVisibleToolsContext = toolVisibility.enabled
        && visibleToolsContextConfig.enabled !== false;
      if (shouldInjectVisibleToolsContext) {
        const visibleToolNames = toolVisibility.listVisibleToolNames();
        const searchToolName = resolveSearchToolNameFromConfig(options.xmlRuntime);
        const maxSkillTokens = Number.isInteger(visibleToolsContextConfig.maxSkillTokens)
          ? visibleToolsContextConfig.maxSkillTokens
          : options.xmlRuntime?.contextPlanning?.toolExposure?.maxCandidateSkillTokens;
        const maxTools = Number.isInteger(visibleToolsContextConfig.maxTools)
          ? visibleToolsContextConfig.maxTools
          : null;

        const visibleToolsContextPrompt = typeof this.buildVisibleToolsContextPrompt === "function"
          ? this.buildVisibleToolsContextPrompt({
            projectRoot: options.projectRoot,
            toolCatalog: this.toolCatalog,
            toolOptions,
            visibleToolNames,
            searchToolName,
            maxTools,
            maxSkillTokens
          })
          : buildRuntimeVisibleToolsContextPrompt({
            projectRoot: options.projectRoot,
            toolCatalog: this.toolCatalog,
            toolOptions,
            visibleToolNames,
            searchToolName,
            maxTools,
            maxSkillTokens
          });

        if (typeof visibleToolsContextPrompt === "string" && visibleToolsContextPrompt.trim().length > 0) {
          extraSystemMessages.push(visibleToolsContextPrompt.trim());
        }
      }
      const decisionMessages = composeDecisionMessages(
        systemPrompt,
        this.buildDecisionStagePrompt?.({
          projectRoot: options.projectRoot,
          xmlRuntime: options.xmlRuntime,
          stage: effectiveStage,
          userInput,
          sessionId,
          memoryRouting: followUpContext.contextPlan?.memoryRouting,
          executionStrategy: followUpContext.contextPlan?.executionStrategy
        }),
        conversationMessages,
        extraSystemMessages
      );
      const phase = buildDecisionPhaseName(currentStage.name, decisionRound);
      const decisionTurn = await this.generateModelTurn(phase, decisionMessages, {
        ...toolOptions,
        decisionStage: currentStage.name
      });
      modelTurns.push(decisionTurn);

      const decision = await this.decisionResolver.resolveDecision({
        decisionTurn,
        baseMessages: decisionMessages,
        modelTurns,
        usedToolCallIds,
        decisionStage: currentStage.name,
        decisionStages: effectiveDecisionStages,
        generateModelTurn: this.generateModelTurn,
        options: toolOptions
      });

      if (decision.mode === "answer") {
        return {
          mode: executedToolCalls.length > 0 ? "tool" : "answer",
          answer: decision.answer,
          executionStrategy: resolvedExecutionStrategy,
          plans: executedPlans,
          toolCalls: executedToolCalls,
          toolResults: executedToolResults,
          modelTurns: summarizeTurns(modelTurns)
        };
      }

      if (decision.mode === "ask_user") {
        return {
          mode: "ask_user",
          askUser: decision.askUser,
          question: decision.askUser?.question ?? decision.question ?? "",
          executionStrategy: resolvedExecutionStrategy,
          plans: executedPlans,
          toolCalls: executedToolCalls,
          toolResults: executedToolResults,
          modelTurns: summarizeTurns(modelTurns)
        };
      }

      if (decision.mode === "plan") {
        if (planRound >= maxPlanRounds) {
          throw new Error(`The runtime reached the maximum planning round limit (${maxPlanRounds}) without advancing to tools or an answer.`);
        }

        planRound += 1;
        executedPlans.push({
          ...decision.plan,
          round: planRound
        });
        latestPlanXml = decision.protocol?.payload ?? decision.rawXml ?? "";
        conversationMessages = [
          ...conversationMessages,
          {
            role: "assistant",
            content: decision.protocol?.payload ?? decision.rawXml ?? ""
          },
          {
            role: "user",
            content: this.buildPlanningFollowUpXml({
              originalUserRequest: userInput,
              plan: decision.plan,
              planXml: decision.protocol?.payload ?? decision.rawXml ?? "",
              sharedContextXml: followUpContext.sharedContextXml,
              memoryRouting: followUpContext.contextPlan?.memoryRouting,
              executionStrategy: followUpContext.contextPlan?.executionStrategy
            })
          }
        ];
        currentStageName = currentStage.transitions.afterPlanStage ?? currentStage.name;
        continue;
      }

      toolRound += 1;
      for (const toolCall of decision.toolCalls) {
        usedToolCallIds.add(toolCall.callId);
        executedToolCalls.push({
          ...toolCall,
          round: toolRound
        });
      }

      const toolResults = await this.executeToolCalls(decision.toolCalls, toolRound, toolOptions, sessionId);
      executedToolResults.push(...toolResults);
      latestToolResults = toolResults;
      if (toolVisibility.enabled) {
        toolVisibility.ingestToolResults(toolResults);
      }

      const postToolContext = await this.buildFollowUpContext({
        userInput,
        sessionId,
        executionStrategy: resolvedExecutionStrategy
      });
      resolvedExecutionStrategy = postToolContext.contextPlan?.executionStrategy ?? resolvedExecutionStrategy;
      conversationMessages = [
        ...conversationMessages,
        {
          role: "assistant",
          content: decision.protocol?.payload ?? decision.rawXml ?? ""
        },
        {
          role: "user",
          content: this.buildToolExecutionFollowUpXml({
            originalUserRequest: userInput,
            toolResults,
            sharedContextXml: postToolContext.sharedContextXml,
            memoryRouting: postToolContext.contextPlan?.memoryRouting,
            executionStrategy: postToolContext.contextPlan?.executionStrategy
          })
        }
      ];
      currentStageName = currentStage.transitions.afterToolResultsStage ?? currentStage.name;
    }

    throw new Error(`The runtime reached the maximum tool round limit (${maxToolRounds}) without producing a final answer.`);
  }

  async buildFollowUpContext(input = {}) {
    const contextPlan = typeof this.toolCatalog.planContext === "function"
      ? await this.toolCatalog.planContext({
        userInput: input.userInput,
        sessionId: input.sessionId,
        executionStrategy: input.executionStrategy
      })
      : null;
    const sharedContextXml = await this.toolCatalog.buildSharedContextXml({
      userInput: input.userInput,
      sessionId: input.sessionId,
      ...(contextPlan
        ? {
          sceneContext: contextPlan.sceneContext,
          memoryBankContext: contextPlan.memoryBankContext,
          memoryRouting: contextPlan.memoryRouting,
          toolExposure: contextPlan.toolExposure,
          mcpContext: contextPlan.mcpContext,
          executionStrategy: contextPlan.executionStrategy
        }
        : {})
    });

    return {
      contextPlan,
      sharedContextXml
    };
  }

  async executeToolCalls(toolCalls, round, options = {}, sessionId = this.defaultSessionId) {
    const results = [];
    const batches = this.allowParallelToolCalls
      ? this.partitionToolCallBatches(toolCalls, options)
      : (Array.isArray(toolCalls) ? toolCalls : []).map((toolCall) => [toolCall]);

    for (const batch of batches) {
      if (batch.length <= 1) {
        const toolCall = batch[0];
        if (toolCall) {
          results.push(await this.executeToolCall(toolCall, round, options, sessionId));
        }
        continue;
      }

      results.push(
        ...(await Promise.all(
          batch.map((toolCall) => this.executeToolCall(toolCall, round, options, sessionId))
        ))
      );
    }
    return results;
  }

  partitionToolCallBatches(toolCalls, options = {}) {
    const batches = [];
    let currentParallelBatch = [];

    for (const toolCall of Array.isArray(toolCalls) ? toolCalls : []) {
      if (this.isParallelSafeToolCall(toolCall, options)) {
        currentParallelBatch.push(toolCall);
        continue;
      }

      if (currentParallelBatch.length > 0) {
        batches.push(currentParallelBatch);
        currentParallelBatch = [];
      }

      batches.push([toolCall]);
    }

    if (currentParallelBatch.length > 0) {
      batches.push(currentParallelBatch);
    }

    return batches;
  }

  isParallelSafeToolCall(toolCall, options = {}) {
    try {
      const binding = this.toolCatalog.get(toolCall.tool, options);
      return binding?.summary?.contract?.concurrency === "parallel_safe";
    } catch {
      return false;
    }
  }

  async executeToolCall(toolCall, round, options = {}, sessionId = this.defaultSessionId) {
    const eventBase = {
      toolCall: {
        tool: toolCall.tool,
        callId: toolCall.callId,
        input: toolCall.input,
        round
      }
    };

    emitEvent(options.onEvent, {
      type: "tool.started",
      ...eventBase
    });

    try {
      const toolResult = await this.toolCatalog.execute(
        toolCall.tool,
        toolCall.input,
        {
          callId: toolCall.callId,
          sessionId
        }
      );

      const result = {
        toolCallId: toolCall.callId,
        tool: toolCall.tool,
        status: "success",
        round,
        result: toolResult
      };

      emitEvent(options.onEvent, {
        type: "tool.completed",
        ...eventBase,
        toolResult
      });

      return result;
    } catch (error) {
      const result = {
        toolCallId: toolCall.callId,
        tool: toolCall.tool,
        status: "error",
        round,
        result: {
          error: normalizeToolExecutionError(error)
        }
      };

      emitEvent(options.onEvent, {
        type: "tool.failed",
        ...eventBase,
        error: result.result.error
      });

      return result;
    }
  }
}

function createRuntimeToolVisibilityState(progressiveDisclosureConfig = {}) {
  const enabled = progressiveDisclosureConfig?.enabled !== false
    && progressiveDisclosureConfig?.mode === "search_only";
  if (!enabled) {
    return {
      enabled: false,
      listVisibleToolNames() {
        return [];
      },
      ingestToolResults() {
        return [];
      }
    };
  }

  const alwaysVisibleToolNames = new Set(
    (Array.isArray(progressiveDisclosureConfig.alwaysVisibleTools) ? progressiveDisclosureConfig.alwaysVisibleTools : [])
      .filter((name) => typeof name === "string" && name.trim().length > 0)
      .map((name) => name.trim())
  );
  const alwaysVisibleToolNameOrder = (Array.isArray(progressiveDisclosureConfig.alwaysVisibleTools) ? progressiveDisclosureConfig.alwaysVisibleTools : [])
    .filter((name) => typeof name === "string" && name.trim().length > 0)
    .map((name) => name.trim())
    .filter((name, index, all) => all.indexOf(name) === index);
  const searchToolName = progressiveDisclosureConfig?.searchTool?.enabled !== false
    && typeof progressiveDisclosureConfig?.searchTool?.name === "string"
    && progressiveDisclosureConfig.searchTool.name.trim().length > 0
    ? progressiveDisclosureConfig.searchTool.name.trim()
    : null;

  if (searchToolName) {
    alwaysVisibleToolNames.add(searchToolName);
    if (!alwaysVisibleToolNameOrder.includes(searchToolName)) {
      alwaysVisibleToolNameOrder.push(searchToolName);
    }
  }

  const visibleToolNames = new Set(alwaysVisibleToolNames);
  const visibleToolOrder = [...alwaysVisibleToolNameOrder];

  return {
    enabled: true,
    listVisibleToolNames() {
      return [...visibleToolOrder];
    },
    ingestToolResults(toolResults) {
      if (!searchToolName) {
        return [];
      }

      const discovered = [];
      for (const toolResult of Array.isArray(toolResults) ? toolResults : []) {
        if (toolResult?.status !== "success" || toolResult?.tool !== searchToolName) {
          continue;
        }

        const matches = toolResult?.result?.outputs?.matches;
        if (!Array.isArray(matches)) {
          continue;
        }

        for (const match of matches) {
          const name = typeof match?.name === "string" ? match.name.trim() : "";
          if (name.length === 0) {
            continue;
          }
          discovered.push(name);
        }
      }

      const newlyVisible = [];
      for (const toolName of discovered) {
        if (alwaysVisibleToolNames.has(toolName) || visibleToolNames.has(toolName)) {
          continue;
        }
        visibleToolNames.add(toolName);
        visibleToolOrder.push(toolName);
        newlyVisible.push(toolName);
      }

      return newlyVisible;
    }
  };
}

function buildConversationMessages(history, userInput) {
  const messages = [];

  if (Array.isArray(history)) {
    messages.push(...history);
  }

  messages.push({
    role: "user",
    content: userInput
  });

  return messages;
}

function composeDecisionMessages(systemPrompt, stagePrompt, conversationMessages, extraSystemMessages = []) {
  const messages = [];

  if (typeof systemPrompt === "string" && systemPrompt.length > 0) {
    messages.push({
      role: "system",
      content: systemPrompt
    });
  }

  if (typeof stagePrompt === "string" && stagePrompt.trim().length > 0) {
    messages.push({
      role: "system",
      content: stagePrompt.trim()
    });
  }

  for (const extra of Array.isArray(extraSystemMessages) ? extraSystemMessages : []) {
    if (typeof extra === "string" && extra.trim().length > 0) {
      messages.push({
        role: "system",
        content: extra.trim()
      });
    }
  }

  messages.push(...(Array.isArray(conversationMessages) ? conversationMessages : []));
  return messages;
}

function buildDecisionPhaseName(stageName, decisionRound) {
  if (decisionRound === 1 && stageName === "initial") {
    return "decision";
  }

  return `decision_${decisionRound}_${stageName}`;
}

function normalizeToolExecutionError(error) {
  if (!error || typeof error !== "object") {
    return {
      message: String(error)
    };
  }

  return {
    name: typeof error.name === "string" && error.name.length > 0 ? error.name : "Error",
    message: typeof error.message === "string" && error.message.length > 0
      ? error.message
      : String(error)
  };
}

function summarizeTurns(turns) {
  return turns.map((turn) => ({
    text: turn.text,
    chunkCount: turn.chunkCount,
    finishReason: turn.finishReason,
    request: turn.request
  }));
}

function overrideStageAllowedKinds(catalog, stageName, allowedKinds) {
  if (!catalog || typeof catalog !== "object" || !catalog.definitions || typeof catalog.definitions !== "object") {
    return catalog;
  }

  const stage = catalog.definitions[stageName];
  if (!stage || typeof stage !== "object") {
    return catalog;
  }

  return {
    ...catalog,
    definitions: {
      ...catalog.definitions,
      [stageName]: {
        ...stage,
        allowedKinds: Array.isArray(allowedKinds) ? [...allowedKinds] : stage.allowedKinds
      }
    }
  };
}

function emitEvent(handler, event) {
  if (typeof handler === "function") {
    handler(event);
  }
}
