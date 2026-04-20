import { RUNTIME_DECISION_OUTPUT_KINDS } from "../contracts/RuntimeDecisionMode.js";
import {
  createRuntimeTurnDirective,
  TURN_DIRECTIVE_CONFIDENCE_LEVELS
} from "../contracts/TurnDirective.js";
import { buildTurnDirectivePointer } from "./XmlDecisionValidationUtils.js";
import { XmlStructuredDecisionValidator } from "./XmlStructuredDecisionValidator.js";
import { createContractIssue } from "./XmlDecisionValidationUtils.js";

const TURN_DIRECTIVE_ROOT_ELEMENT_NAME = "turn_directive";
const TURN_DIRECTIVE_SCHEMA = Object.freeze({
  type: "object",
  properties: {
    allowed_kinds: {
      type: "array",
      minItems: 1,
      items: {
        type: "string",
        enum: [...RUNTIME_DECISION_OUTPUT_KINDS]
      }
    },
    preferred_kind: {
      type: "string",
      enum: [...RUNTIME_DECISION_OUTPUT_KINDS]
    },
    confidence: {
      type: "string",
      enum: [...TURN_DIRECTIVE_CONFIDENCE_LEVELS],
      default: "medium"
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
  required: ["allowed_kinds"],
  additionalProperties: false
});

export class XmlTurnDirectiveDecisionValidator {
  constructor(options = {}) {
    this.validator = new XmlStructuredDecisionValidator({
      projectRoot: options.projectRoot,
      rootElementName: TURN_DIRECTIVE_ROOT_ELEMENT_NAME,
      validationLabel: "turn-directive",
      schema: TURN_DIRECTIVE_SCHEMA,
      buildIssuePointer: buildTurnDirectivePointer,
      mapValidatedData: (validatedData) => ({
        turnDirective: createRuntimeTurnDirective(validatedData)
      })
    });
  }

  validate(rawXml, options = {}) {
    const validation = this.validator.validate(rawXml);
    if (!validation.ok) {
      return validation;
    }

    const stageAllowedKinds = Array.isArray(options.stageAllowedKinds)
      ? options.stageAllowedKinds
      : null;

    if (stageAllowedKinds && stageAllowedKinds.length > 0) {
      const invalidKinds = validation.turnDirective.allowedKinds.filter(
        (kind) => !stageAllowedKinds.includes(kind)
      );
      const issues = [];
      if (invalidKinds.length > 0) {
        issues.push(createContractIssue(
          `turn_directive.allowed_kinds must be a subset of the stage allowed kinds. Invalid: ${invalidKinds.join(", ")}.`,
          buildTurnDirectivePointer("/allowed_kinds")
        ));
      }

      if (
        validation.turnDirective.preferredKind &&
        !validation.turnDirective.allowedKinds.includes(validation.turnDirective.preferredKind)
      ) {
        issues.push(createContractIssue(
          "turn_directive.preferred_kind must be one of turn_directive.allowed_kinds.",
          buildTurnDirectivePointer("/preferred_kind")
        ));
      }

      if (issues.length > 0) {
        return {
          ok: false,
          failureKind: "schema_failure",
          errorMessage: "Model turn_directive XML failed stage-aware validation.",
          issues
        };
      }
    }

    return validation;
  }
}
