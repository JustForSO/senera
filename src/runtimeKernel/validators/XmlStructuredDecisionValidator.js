import { validateJsonSchemaValue } from "../../jsonSchema/index.js";
import {
  coerceXmlValueForJsonSchema,
  normalizeXmlNode,
  parseXmlDocument
} from "../../xmlBaseline/index.js";
import { createContractIssue } from "./XmlDecisionValidationUtils.js";

export class XmlStructuredDecisionValidator {
  constructor(options = {}) {
    this.projectRoot = options.projectRoot;
    this.rootElementName = normalizeRequiredString(options.rootElementName, "rootElementName");
    this.rootPointer = typeof options.rootPointer === "string" && options.rootPointer.length > 0
      ? options.rootPointer
      : `/${this.rootElementName}[0]`;
    this.validationLabel = typeof options.validationLabel === "string" && options.validationLabel.length > 0
      ? options.validationLabel
      : this.rootElementName;
    this.schema = options.schema ?? {
      type: "object",
      properties: {},
      additionalProperties: false
    };
    this.buildIssuePointer = typeof options.buildIssuePointer === "function"
      ? options.buildIssuePointer
      : ((pointer) => pointer);
    this.mapValidatedData = typeof options.mapValidatedData === "function"
      ? options.mapValidatedData
      : ((validatedData) => ({ value: validatedData }));
  }

  validate(rawXml) {
    const parsed = parseXmlDocument(rawXml, {
      projectRoot: this.projectRoot
    });
    if (!parsed.ok) {
      return {
        ok: false,
        failureKind: "parse_failure",
        errorMessage: `Model ${this.validationLabel} XML parsing failed: ${parsed.issue.message}`,
        issues: [parsed.issue]
      };
    }

    const rootNode = parsed.value.document[this.rootElementName];
    if (!rootNode || typeof rootNode !== "object") {
      const errorMessage = `Missing <${this.rootElementName}> root element.`;
      return {
        ok: false,
        failureKind: "contract_failure",
        errorMessage,
        issues: [createContractIssue(errorMessage, `/${this.rootElementName}`)]
      };
    }

    const normalized = normalizeXmlNode(rootNode, this.rootPointer, parsed.value.locations);
    const coerced = coerceXmlValueForJsonSchema(normalized.value, this.schema);
    const validated = validateJsonSchemaValue(
      coerced,
      this.schema,
      normalized.pointerMap
    );

    if (!validated.ok) {
      return {
        ok: false,
        failureKind: "schema_failure",
        errorMessage: `Model ${this.validationLabel} XML failed schema validation.`,
        issues: validated.issues.map((issue) => ({
          ...issue,
          pointer: this.buildIssuePointer(issue.pointer)
        }))
      };
    }

    return {
      ok: true,
      rawXml,
      validatedData: validated.data,
      ...normalizeMappedValidationOutput(this.mapValidatedData(validated.data))
    };
  }
}

function normalizeMappedValidationOutput(value) {
  return isRecord(value)
    ? value
    : {
      value
    };
}

function normalizeRequiredString(value, label) {
  if (typeof value === "string" && value.length > 0) {
    return value;
  }

  throw new Error(`XmlStructuredDecisionValidator requires a non-empty ${label}.`);
}

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
