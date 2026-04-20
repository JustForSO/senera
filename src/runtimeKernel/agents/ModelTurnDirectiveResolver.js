import { buildRepairXml } from "../../xmlBaseline/index.js";
import { buildRuntimeRepairSummary } from "../policies/RuntimeRepairPolicy.js";
import { createRuntimeTurnDirective } from "../contracts/TurnDirective.js";
import { XmlTurnDirectiveDecisionValidator } from "../validators/XmlTurnDirectiveDecisionValidator.js";
import {
  buildTurnDirectiveAgentSystemPrompt,
  buildTurnDirectiveRepairHintMarkdown
} from "./TurnDirectiveAgentPromptBuilder.js";
import { buildTurnDirectiveRequestXml } from "./TurnDirectiveRequestXmlBuilder.js";

export const DEFAULT_MAX_TURN_DIRECTIVE_REPAIR_ATTEMPTS = 1;

export class ModelTurnDirectiveResolver {
  constructor(options = {}) {
    this.projectRoot = options.projectRoot;
    this.chatClient = options.chatClient;
    this.model = options.model;
    this.temperature = options.temperature;
    this.maxOutputTokens = options.maxOutputTokens;
    this.defaultMaxRepairAttempts = Number.isInteger(options.maxRepairAttempts)
      ? options.maxRepairAttempts
      : DEFAULT_MAX_TURN_DIRECTIVE_REPAIR_ATTEMPTS;
    this.systemPrompt = options.systemPrompt ?? {};
    this.validator = options.validator ?? new XmlTurnDirectiveDecisionValidator({
      projectRoot: this.projectRoot
    });
  }

  async resolve(input = {}) {
    if (!this.chatClient || typeof this.chatClient.generateText !== "function") {
      throw new Error("ModelTurnDirectiveResolver requires a chatClient.generateText implementation.");
    }

    const requestXml = buildTurnDirectiveRequestXml(input);
    const baseMessages = [
      {
        role: "system",
        content: buildTurnDirectiveAgentSystemPrompt({
          projectRoot: this.projectRoot,
          systemPrompt: this.systemPrompt,
          request: input.userInput,
          stage: input.stage
        })
      },
      {
        role: "user",
        content: requestXml
      }
    ];
    const maxRepairAttempts = Number.isInteger(input.maxRepairAttempts)
      ? input.maxRepairAttempts
      : this.defaultMaxRepairAttempts;
    const modelTurns = [];
    let messages = baseMessages;
    let phase = "turn_directive";
    const stageAllowedKinds = Array.isArray(input.stage?.allowedKinds) ? input.stage.allowedKinds : null;

    for (let attempt = 0; attempt <= maxRepairAttempts; attempt += 1) {
      const turn = await this.generateTurn(phase, messages, input);
      modelTurns.push(turn);

      const validation = this.validator.validate(turn.text, {
        stageAllowedKinds
      });
      if (validation.ok) {
        return createRuntimeTurnDirective({
          ...validation.turnDirective,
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
          content: buildTurnDirectiveRepairXml({
            projectRoot: this.projectRoot,
            issues: validation.issues,
            failureKind: validation.failureKind,
            stageAllowedKinds
          })
        }
      ];
      phase = `turn_directive_repair_${attempt + 1}`;
    }

    throw new Error("Turn directive resolution failed without producing a valid <turn_directive> XML block.");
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

function buildTurnDirectiveRepairXml(input = {}) {
  return buildRepairXml({
    summary: buildRuntimeRepairSummary(input.failureKind, { projectRoot: input.projectRoot }),
    issues: Array.isArray(input.issues) ? input.issues : [],
    expectedOutput: {
      stageName: "turn_directive",
      allowedKinds: ["turn_directive"],
      protocolKinds: ["xml"],
      xmlOnly: true,
      requireSingleRoot: true,
      allowMixedText: false
    },
    toolReferences: [],
    repairHintMarkdown: buildTurnDirectiveRepairHintMarkdown({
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
