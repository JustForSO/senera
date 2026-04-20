import Ajv from "ajv";
import parseJson from "json-parse-even-better-errors";
import { stringify as stringifyWithPointers } from "json-source-map";

import { JSON_SCHEMA_VALIDATOR_OPTIONS } from "./JsonSchemaDefaults.js";

export function validateJsonSchemaValue(value, schema, pointerMap = {}) {
  const ajv = new Ajv(JSON_SCHEMA_VALIDATOR_OPTIONS);
  const validate = ajv.compile(schema);
  const workingCopy = structuredClone(value);
  const ok = validate(workingCopy);
  const { json, pointers } = stringifyWithPointers(workingCopy, null, 2);

  parseJson(json);

  if (ok) {
    return {
      ok: true,
      data: workingCopy,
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

  if (
    error.keyword === "additionalProperties" &&
    typeof error.params === "object" &&
    error.params !== null
  ) {
    const additionalProperty = error.params.additionalProperty;
    if (additionalProperty) {
      return `${error.instancePath}/${escapeJsonPointer(additionalProperty)}`;
    }
  }

  return error.instancePath || "";
}

function escapeJsonPointer(segment) {
  return segment.replaceAll("~", "~0").replaceAll("/", "~1");
}
