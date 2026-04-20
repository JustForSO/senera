function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function normalizeSchemaTypes(schema) {
  const rawType = schema?.type;
  if (typeof rawType === "string" && rawType.length > 0) {
    return [rawType];
  }
  if (Array.isArray(rawType)) {
    return rawType.filter((item) => typeof item === "string" && item.length > 0);
  }

  const inferred = [];
  if (schema && typeof schema === "object") {
    if (schema.items) {
      inferred.push("array");
    }
    if (schema.properties && typeof schema.properties === "object") {
      inferred.push("object");
    }
  }
  return inferred;
}

/**
 * XML->JS normalization often produces empty strings for self-closing tags like `<field />`.
 * For schema-driven validation, treat empty strings as "missing" for non-string types, and
 * for strings that require non-empty values (minLength >= 1). This allows defaults to apply
 * and avoids spurious schema failures on empty array/object containers.
 */
export function coerceXmlValueForJsonSchema(value, schema) {
  return coerceValue(value, schema);
}

function coerceValue(value, schema) {
  if (!schema || typeof schema !== "object") {
    return value;
  }

  const schemaTypes = normalizeSchemaTypes(schema);
  const allowsString = schemaTypes.includes("string");
  const minLength = Number.isFinite(schema.minLength) ? schema.minLength : null;

  if (value === "") {
    if (!allowsString) {
      if (schemaTypes.includes("array")) {
        return [];
      }
      if (schemaTypes.includes("object")) {
        return {};
      }
      return undefined;
    }
    if (typeof minLength === "number" && minLength >= 1) {
      return undefined;
    }
    return value;
  }

  if (Array.isArray(value)) {
    const itemSchema = schema.items;
    if (!itemSchema || typeof itemSchema !== "object") {
      return value;
    }

    const coercedItems = value
      .map((item) => coerceValue(item, itemSchema))
      .filter((item) => item !== undefined);
    return coercedItems;
  }

  if (isRecord(value)) {
    const properties = isRecord(schema.properties) ? schema.properties : {};
    const additionalPropertiesSchema = isRecord(schema.additionalProperties) ? schema.additionalProperties : null;

    let changed = false;
    const output = {};
    for (const [key, childValue] of Object.entries(value)) {
      const childSchema = properties[key] ?? additionalPropertiesSchema;
      const coercedChildValue = childSchema
        ? coerceValue(childValue, childSchema)
        : childValue;

      if (coercedChildValue === undefined) {
        changed = true;
        continue;
      }

      if (coercedChildValue !== childValue) {
        changed = true;
      }

      output[key] = coercedChildValue;
    }

    return changed ? output : value;
  }

  return value;
}
