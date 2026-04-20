import Ajv from "ajv";

import { JSON_SCHEMA_VALIDATOR_OPTIONS } from "./JsonSchemaDefaults.js";
import { formatJsonSchemaErrors } from "./JsonSchemaErrorFormatter.js";

export function compileJsonSchema(schema) {
  const ajv = new Ajv(JSON_SCHEMA_VALIDATOR_OPTIONS);
  const validate = ajv.compile(schema);

  return {
    parse(input, label) {
      const workingCopy = structuredClone(input);
      const ok = validate(workingCopy);
      if (ok) {
        return workingCopy;
      }

      const details = formatJsonSchemaErrors(validate.errors ?? []);
      throw new Error(`${label} failed schema validation.${details ? ` ${details}` : ""}`);
    }
  };
}
