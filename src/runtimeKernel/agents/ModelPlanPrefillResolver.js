import { buildRepairXml } from "../../xmlBaseline/index.js";
import { buildRuntimeRepairSummary } from "../policies/RuntimeRepairPolicy.js";
import { XmlPlanDecisionValidator } from "../validators/XmlPlanDecisionValidator.js";
import { buildPlanPrefillAgentSystemPrompt, buildPlanPrefillRepairHintMarkdown } from "./PlanPrefillPromptBuilder.js";
import { buildPlanPrefillRequestXml } from "./PlanPrefillRequestXmlBuilder.js";

export const DEFAULT_MAX_PLAN_PREFILL_REPAIR_ATTEMPTS = 1;

export class ModelPlanPrefillResolver {
  constructor(options = {}) {
    this.projectRoot = options.projectRoot;
    this.chatClient = options.chatClient;
    this.model = options.model;
    this.temperature = options.temperature;
    this.maxOutputTokens = options.maxOutputTokens;
    this.defaultMaxRepairAttempts = Number.isInteger(options.maxRepairAttempts)
      ? options.maxRepairAttempts
      : DEFAULT_MAX_PLAN_PREFILL_REPAIR_ATTEMPTS;
    this.systemPrompt = options.systemPrompt ?? {};
    this.validator = options.validator ?? new XmlPlanDecisionValidator({
      projectRoot: this.projectRoot
    });
  }

  async resolve(input = {}) {
    if (!this.chatClient || typeof this.chatClient.generateText !== "function") {
      throw new Error("ModelPlanPrefillResolver requires a chatClient.generateText implementation.");
    }

    const requestXml = buildPlanPrefillRequestXml(input);
    const baseMessages = [
      {
        role: "system",
        content: buildPlanPrefillAgentSystemPrompt({
          projectRoot: this.projectRoot,
          systemPrompt: this.systemPrompt,
          request: input.userInput,
          executionStrategy: input.executionStrategy,
          toolExposure: input.toolExposure,
          memoryRouting: input.memoryRouting,
          mcpContext: input.mcpContext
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
    let messages = baseMessages;
    let phase = "plan_prefill";

    for (let attempt = 0; attempt <= maxRepairAttempts; attempt += 1) {
      const turn = await this.generateTurn(phase, messages, input);

      const validation = this.validator.validate(turn.text);
      if (validation.ok) {
        return {
          plan: validation.plan,
          rawXml: validation.rawXml
        };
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
          content: buildPlanPrefillRepairXml({
            projectRoot: this.projectRoot,
            issues: validation.issues,
            failureKind: validation.failureKind
          })
        }
      ];
      phase = `plan_prefill_repair_${attempt + 1}`;
    }

    throw new Error("Plan prefill resolution failed without producing a valid <plan> XML block.");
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

function buildPlanPrefillRepairXml(input = {}) {
  return buildRepairXml({
    summary: buildRuntimeRepairSummary(input.failureKind, { projectRoot: input.projectRoot }),
    issues: Array.isArray(input.issues) ? input.issues : [],
    expectedOutput: {
      stageName: "plan_prefill",
      allowedKinds: ["plan"],
      protocolKinds: ["xml"],
      xmlOnly: true,
      requireSingleRoot: true,
      allowMixedText: false
    },
    toolReferences: [],
    repairHintMarkdown: buildPlanPrefillRepairHintMarkdown({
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
