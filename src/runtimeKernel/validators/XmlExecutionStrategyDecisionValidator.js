import {
  createRuntimeExecutionStrategy,
  EXECUTION_STRATEGY_COMPLEXITY_LEVELS,
  EXECUTION_STRATEGY_MODES,
  EXECUTION_STRATEGY_RISK_LEVELS
} from "../contracts/ExecutionStrategy.js";
import { buildExecutionStrategyPointer } from "./XmlDecisionValidationUtils.js";
import { XmlStructuredDecisionValidator } from "./XmlStructuredDecisionValidator.js";

const EXECUTION_STRATEGY_ROOT_ELEMENT_NAME = "execution_strategy";
const EXECUTION_STRATEGY_SCHEMA = Object.freeze({
  type: "object",
  properties: {
    recommended_mode: {
      type: "string",
      enum: [...EXECUTION_STRATEGY_MODES]
    },
    complexity: {
      type: "string",
      enum: [...EXECUTION_STRATEGY_COMPLEXITY_LEVELS]
    },
    risk_level: {
      type: "string",
      enum: [...EXECUTION_STRATEGY_RISK_LEVELS]
    },
    prefill_plan: {
      type: "boolean",
      default: false
    },
    reasons: {
      type: "array",
      items: {
        type: "string",
        minLength: 1
      },
      default: []
    }
  },
  required: ["recommended_mode", "complexity", "risk_level"],
  additionalProperties: false
});

export class XmlExecutionStrategyDecisionValidator {
  constructor(options = {}) {
    this.validator = new XmlStructuredDecisionValidator({
      projectRoot: options.projectRoot,
      rootElementName: EXECUTION_STRATEGY_ROOT_ELEMENT_NAME,
      validationLabel: "execution-strategy",
      schema: EXECUTION_STRATEGY_SCHEMA,
      buildIssuePointer: buildExecutionStrategyPointer,
      mapValidatedData: (validatedData) => ({
        executionStrategy: createRuntimeExecutionStrategy(validatedData)
      })
    });
  }

  validate(rawXml) {
    return this.validator.validate(rawXml);
  }
}
