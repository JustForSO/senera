import {
  createRuntimePlan
} from "../contracts/RuntimeDecisionEnvelope.js";
import {
  buildPlanPointer
} from "./XmlDecisionValidationUtils.js";
import { XmlStructuredDecisionValidator } from "./XmlStructuredDecisionValidator.js";

const PLAN_ROOT_ELEMENT_NAME = "plan";
const PLAN_SCHEMA = Object.freeze({
  type: "object",
  properties: {
    summary: {
      type: "string",
      minLength: 1
    },
    steps: {
      type: "array",
      items: {
        type: "string",
        minLength: 1
      },
      default: []
    },
    candidate_tools: {
      type: "array",
      items: {
        type: "string",
        minLength: 1
      },
      default: []
    },
    completion_criteria: {
      type: "string",
      minLength: 1
    }
  },
  required: ["summary", "completion_criteria"],
  additionalProperties: false
});

export class XmlPlanDecisionValidator {
  constructor(options = {}) {
    this.validator = new XmlStructuredDecisionValidator({
      projectRoot: options.projectRoot,
      rootElementName: PLAN_ROOT_ELEMENT_NAME,
      validationLabel: "plan",
      schema: PLAN_SCHEMA,
      buildIssuePointer: buildPlanPointer,
      mapValidatedData: (validatedData) => ({
        plan: createRuntimePlan({
          summary: validatedData.summary,
          steps: validatedData.steps,
          candidateTools: validatedData.candidate_tools,
          completionCriteria: validatedData.completion_criteria
        })
      })
    });
  }

  validate(rawXml) {
    return this.validator.validate(rawXml);
  }
}
