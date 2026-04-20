import {
  createRuntimeAskUser
} from "../contracts/RuntimeDecisionEnvelope.js";
import {
  buildAskUserPointer
} from "./XmlDecisionValidationUtils.js";
import { XmlStructuredDecisionValidator } from "./XmlStructuredDecisionValidator.js";

const ASK_USER_ROOT_ELEMENT_NAME = "ask_user";
const ASK_USER_SCHEMA = Object.freeze({
  type: "object",
  properties: {
    question: {
      type: "string",
      minLength: 1
    },
    reason: {
      type: "string",
      minLength: 1
    },
    missing_inputs: {
      type: "array",
      items: {
        type: "string",
        minLength: 1
      },
      default: []
    },
    options: {
      type: "array",
      items: {
        type: "string",
        minLength: 1
      },
      default: []
    },
    answer_format: {
      type: "string",
      minLength: 1
    }
  },
  required: ["question"],
  additionalProperties: false
});

export class XmlAskUserDecisionValidator {
  constructor(options = {}) {
    this.validator = new XmlStructuredDecisionValidator({
      projectRoot: options.projectRoot,
      rootElementName: ASK_USER_ROOT_ELEMENT_NAME,
      validationLabel: "ask-user",
      schema: ASK_USER_SCHEMA,
      buildIssuePointer: buildAskUserPointer,
      mapValidatedData: (validatedData) => ({
        askUser: createRuntimeAskUser(validatedData)
      })
    });
  }

  validate(rawXml) {
    return this.validator.validate(rawXml);
  }
}
