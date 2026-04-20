import Ajv from "ajv";
import parseJson from "json-parse-even-better-errors";
import { stringify as stringifyWithPointers } from "json-source-map";
import { zodToJsonSchema } from "zod-to-json-schema";

import { XML_SCHEMA_VALIDATOR_OPTIONS } from "./XmlBaselineConstants.js";
import { escapeJsonPointer } from "./XmlValueUtilities.js";

export function validateNormalizedXml(normalizedValue, schema, pointerMap) {
  const jsonSchema = zodToJsonSchema(schema, {
    $refStrategy: "none"
  });
  const ajv = new Ajv(XML_SCHEMA_VALIDATOR_OPTIONS);
  const validate = ajv.compile(jsonSchema);
  const workingCopy = structuredClone(normalizedValue);
  const valid = validate(workingCopy);

  const { json, pointers } = stringifyWithPointers(workingCopy, null, 2);
  parseJson(json);

  if (valid) {
    return {
      ok: true,
      data: schema.parse(workingCopy),
      jsonSnapshot: json
    };
  }

  return {
    ok: false,
    issues: mapAjvIssues(validate.errors ?? [], pointerMap, pointers),
    jsonSnapshot: json
  };
}

function mapAjvIssues(errors, pointerMap, jsonPointers) {
  return errors.map((error) => {
    const pointer = resolveValidationPointer(error);
    const xmlLocation = pointerMap[pointer] ?? pointerMap[error.instancePath] ?? pointerMap[""];
    const jsonLocation =
      jsonPointers[pointer]?.value ??
      jsonPointers[error.instancePath]?.value ??
      jsonPointers[""]?.value ??
      null;

    return {
      phase: "schema_validation",
      keyword: error.keyword,
      message: error.message ?? "Schema validation failed.",
      pointer,
      line: xmlLocation?.line ?? null,
      column: xmlLocation?.column ?? null,
      jsonLine: jsonLocation?.line ?? null,
      jsonColumn: jsonLocation?.column ?? null
    };
  });
}

function resolveValidationPointer(error) {
  if (error.keyword === "required" && typeof error.params === "object" && error.params !== null) {
    const missingProperty = error.params.missingProperty;
    if (missingProperty) {
      return `${error.instancePath}/${escapeJsonPointer(missingProperty)}`;
    }
  }

  return error.instancePath || "";
}
