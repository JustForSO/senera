import {
  createAskUserDecisionEnvelope,
  createAnswerDecisionEnvelope,
  createPlanDecisionEnvelope,
  createToolDecisionEnvelope
} from "../contracts/RuntimeDecisionEnvelope.js";
import {
  createRuntimeDecisionModeCatalog,
  getRuntimeDecisionModeDefinition
} from "../contracts/RuntimeDecisionMode.js";
import { XmlAnswerDecisionValidator } from "./XmlAnswerDecisionValidator.js";
import { XmlAskUserDecisionValidator } from "./XmlAskUserDecisionValidator.js";
import { XmlPlanDecisionValidator } from "./XmlPlanDecisionValidator.js";
import { XmlToolCallDecisionValidator } from "./XmlToolCallDecisionValidator.js";

export class XmlRuntimeDecisionModeRegistry {
  constructor(options = {}) {
    const projectRoot = options.projectRoot;
    const toolCatalog = options.toolCatalog;
    this.modeCatalog = createRuntimeDecisionModeCatalog(options.decisionModes);
    const answerModeDefinition = getRuntimeDecisionModeDefinition("answer", this.modeCatalog);
    const answerValidator = options.answerValidator ?? new XmlAnswerDecisionValidator({
      projectRoot
    });
    const askUserValidator = options.askUserValidator ?? new XmlAskUserDecisionValidator({
      projectRoot
    });
    const planValidator = options.planValidator ?? new XmlPlanDecisionValidator({
      projectRoot
    });
    const toolCallValidator = options.toolCallValidator ?? new XmlToolCallDecisionValidator({
      projectRoot,
      toolCatalog
    });

    this.handlers = new Map([
      createXmlDecisionModeHandler({
        kind: "answer",
        modeDefinition: answerModeDefinition,
        validator: answerValidator,
        createDecision: (validated) => createAnswerDecisionEnvelope({
          answer: validated.answer,
          protocol: {
            kind: answerModeDefinition?.protocol?.kind ?? "xml",
            payload: validated.rawXml
          }
        })
      }),
      createXmlDecisionModeHandler({
        kind: "ask_user",
        modeDefinition: getRuntimeDecisionModeDefinition("ask_user", this.modeCatalog),
        validator: askUserValidator,
        createDecision: (validated) => createAskUserDecisionEnvelope({
          rawXml: validated.rawXml,
          askUser: validated.askUser
        })
      }),
      createXmlDecisionModeHandler({
        kind: "plan",
        modeDefinition: getRuntimeDecisionModeDefinition("plan", this.modeCatalog),
        validator: planValidator,
        createDecision: (validated) => createPlanDecisionEnvelope({
          rawXml: validated.rawXml,
          plan: validated.plan
        })
      }),
      createXmlDecisionModeHandler({
        kind: "tool_calls",
        modeDefinition: getRuntimeDecisionModeDefinition("tool_calls", this.modeCatalog),
        validator: toolCallValidator,
        createDecision: (validated) => createToolDecisionEnvelope({
          rawXml: validated.rawXml,
          toolCalls: validated.toolCalls
        })
      })
    ]);
  }

  get(kind) {
    return this.handlers.get(kind) ?? null;
  }

  list() {
    return [...this.handlers.values()];
  }
}

function createXmlDecisionModeHandler(input = {}) {
  return [
    input.kind,
    Object.freeze({
      kind: input.kind,
      protocol: input.modeDefinition?.protocol ?? {},
      validate: (rawXml, context = {}) => input.validator.validate(rawXml, context),
      createDecision: input.createDecision
    })
  ];
}
