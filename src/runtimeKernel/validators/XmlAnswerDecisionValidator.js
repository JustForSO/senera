import { buildAnswerPointer } from "./XmlDecisionValidationUtils.js";
import { XmlStructuredDecisionValidator } from "./XmlStructuredDecisionValidator.js";

const ANSWER_ROOT_ELEMENT_NAME = "answer";
const ANSWER_SCHEMA = Object.freeze({
  type: "object",
  properties: {
    content: {
      type: "string",
      minLength: 1
    }
  },
  required: ["content"],
  additionalProperties: false
});

export class XmlAnswerDecisionValidator {
  constructor(options = {}) {
    this.validator = new XmlStructuredDecisionValidator({
      projectRoot: options.projectRoot,
      rootElementName: ANSWER_ROOT_ELEMENT_NAME,
      validationLabel: "answer",
      schema: ANSWER_SCHEMA,
      buildIssuePointer: buildAnswerPointer,
      mapValidatedData: (validatedData) => ({
        answer: typeof validatedData.content === "string" ? validatedData.content : ""
      })
    });
  }

  validate(rawXml) {
    return this.validator.validate(rawXml);
  }
}
