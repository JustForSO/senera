import { buildRepairXml } from "../../xmlBaseline/index.js";
import { buildRuntimeRepairSummary } from "../policies/RuntimeRepairPolicy.js";
import { createRuntimeExecutionStrategy } from "../contracts/ExecutionStrategy.js";
import { XmlExecutionStrategyDecisionValidator } from "../validators/XmlExecutionStrategyDecisionValidator.js";
import { buildExecutionStrategyAgentSystemPrompt, buildExecutionStrategyRepairHintMarkdown } from "./ExecutionStrategyAgentPromptBuilder.js";
import { buildExecutionStrategyRequestXml } from "./ExecutionStrategyRequestXmlBuilder.js";

export const DEFAULT_MAX_EXECUTION_STRATEGY_REPAIR_ATTEMPTS = 1;

export class ModelExecutionStrategyResolver {
  constructor(options = {}) {
    this.projectRoot = options.projectRoot;
    this.chatClient = options.chatClient;
    this.model = options.model;
    this.temperature = options.temperature;
    this.maxOutputTokens = options.maxOutputTokens;
    this.defaultMaxRepairAttempts = Number.isInteger(options.maxRepairAttempts)
      ? options.maxRepairAttempts
      : DEFAULT_MAX_EXECUTION_STRATEGY_REPAIR_ATTEMPTS;
    this.systemPrompt = options.systemPrompt ?? {};
    this.validator = options.validator ?? new XmlExecutionStrategyDecisionValidator({
      projectRoot: this.projectRoot
    });
  }

  async resolve(input = {}) {
    if (!this.chatClient || typeof this.chatClient.generateText !== "function") {
      throw new Error("ModelExecutionStrategyResolver requires a chatClient.generateText implementation.");
    }

    const strategyRequestXml = buildExecutionStrategyRequestXml(input);
    const baseMessages = [
      {
        role: "system",
        content: buildExecutionStrategyAgentSystemPrompt({
          projectRoot: this.projectRoot,
          systemPrompt: this.systemPrompt,
          request: input.userInput,
          toolExposure: input.toolExposure,
          memoryRouting: input.memoryRouting,
          mcpContext: input.mcpContext
        })
      },
      {
        role: "user",
        content: strategyRequestXml
      }
    ];
    const maxRepairAttempts = Number.isInteger(input.maxRepairAttempts)
      ? input.maxRepairAttempts
      : this.defaultMaxRepairAttempts;
    const modelTurns = [];
    let messages = baseMessages;
    let phase = "execution_strategy";

    for (let attempt = 0; attempt <= maxRepairAttempts; attempt += 1) {
      const turn = await this.generateTurn(phase, messages, input);
      modelTurns.push(turn);

      const validation = this.validator.validate(turn.text);
      if (validation.ok) {
        return createRuntimeExecutionStrategy({
          ...validation.executionStrategy,
          rawXml: validation.rawXml,
          sourceKind: "model_subagent",
          modelTurns
        });
      }

      if (attempt === maxRepairAttempts) {
        throw new Error(validation.errorMessage);
      }

      messages = [
        ...messages,
        {
          role: "assistant",
          content: turn.text
        },
        {
          role: "user",
          content: buildExecutionStrategyRepairXml({
            projectRoot: this.projectRoot,
            issues: validation.issues,
            failureKind: validation.failureKind
          })
        }
      ];
      phase = `execution_strategy_repair_${attempt + 1}`;
    }

    throw new Error("Execution strategy resolution failed without producing a valid XML strategy block.");
  }

  async generateTurn(phase, messages, input = {}) {
    return this.chatClient.generateText({
      messages,
      phase,
      model: input.model ?? this.model,
      temperature: input.temperature ?? this.temperature,
      maxOutputTokens: input.maxOutputTokens ?? this.maxOutputTokens,
      signal: input.signal,
      onEvent: (event) => {
        emitEvent(input.onEvent, {
          ...event,
          phase,
          source: "model"
        });
      }
    });
  }
}

function buildExecutionStrategyRepairXml(input = {}) {
  return buildRepairXml({
    summary: buildRuntimeRepairSummary(input.failureKind, { projectRoot: input.projectRoot }),
    issues: Array.isArray(input.issues) ? input.issues : [],
    expectedOutput: {
      stageName: "execution_strategy",
      allowedKinds: ["execution_strategy"],
      protocolKinds: ["xml"],
      xmlOnly: true,
      requireSingleRoot: true,
      allowMixedText: false
    },
    toolReferences: [],
    repairHintMarkdown: buildExecutionStrategyRepairHintMarkdown({
      projectRoot: input.projectRoot
    })
  }, {
    projectRoot: input.projectRoot
  });
}

function emitEvent(handler, event) {
  if (typeof handler === "function") {
    handler(event);
  }
}
