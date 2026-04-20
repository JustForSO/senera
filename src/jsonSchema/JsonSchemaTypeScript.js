function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function normalizeOptions(options = {}) {
  return {
    compact: options.compact === true,
    maxDepth: Number.isInteger(options.maxDepth) && options.maxDepth > 0 ? options.maxDepth : 3,
    maxProperties: Number.isInteger(options.maxProperties) && options.maxProperties > 0 ? options.maxProperties : 8,
    maxUnionVariants: Number.isInteger(options.maxUnionVariants) && options.maxUnionVariants > 0 ? options.maxUnionVariants : 6,
    maxEnumValues: Number.isInteger(options.maxEnumValues) && options.maxEnumValues > 0 ? options.maxEnumValues : 8,
    indent: typeof options.indent === "string" && options.indent.length > 0 ? options.indent : "  ",
    truncateLength: Number.isInteger(options.truncateLength) && options.truncateLength > 0
      ? options.truncateLength
      : null
  };
}

export function renderJsonSchemaTypeExpression(schema, options = {}) {
  const normalizedOptions = normalizeOptions(options);
  const rendered = renderSchemaType(schema, normalizedOptions, 0);
  return finalizeRenderedType(rendered, normalizedOptions);
}

export function renderJsonSchemaTypeAlias(schema, aliasName = "Input", options = {}) {
  const normalizedAlias = typeof aliasName === "string" && aliasName.trim().length > 0
    ? aliasName.trim()
    : "Input";
  const rendered = renderJsonSchemaTypeExpression(schema, options);
  return `type ${normalizedAlias} = ${rendered};`;
}

export function buildSchemaTypeSignatures(schema, options = {}) {
  return {
    detailed: renderJsonSchemaTypeAlias(schema, options.aliasName ?? "Input", {
      maxDepth: options.maxDepth ?? 3,
      maxProperties: options.maxProperties ?? 8,
      maxUnionVariants: options.maxUnionVariants ?? 6,
      maxEnumValues: options.maxEnumValues ?? 8
    }),
    compact: renderJsonSchemaTypeExpression(schema, {
      compact: true,
      maxDepth: options.compactMaxDepth ?? 2,
      maxProperties: options.compactMaxProperties ?? 5,
      maxUnionVariants: options.compactMaxUnionVariants ?? 3,
      maxEnumValues: options.compactMaxEnumValues ?? 6,
      truncateLength: options.compactTruncateLength ?? 220
    })
  };
}

export function buildSchemaFieldSummaries(schema, argumentNotes = {}) {
  const properties = resolveSchemaProperties(schema);
  const required = new Set(Array.isArray(schema?.required) ? schema.required : []);

  return Object.entries(properties)
    .map(([name, definition]) => buildFieldSummary(name, definition, required.has(name), argumentNotes[name] ?? null))
    .sort((left, right) => left.name.localeCompare(right.name));
}

function buildFieldSummary(name, definition, required, note) {
  const schema = isRecord(definition) ? definition : {};

  return {
    name,
    required,
    type: renderJsonSchemaTypeExpression(schema, {
      compact: true,
      maxDepth: 2,
      maxProperties: 4,
      maxUnionVariants: 3,
      maxEnumValues: 6,
      truncateLength: 120
    }),
    defaultValue: Object.prototype.hasOwnProperty.call(schema, "default") ? formatInlineValue(schema.default) : null,
    enumValues: Array.isArray(schema.enum) ? schema.enum.map((value) => formatLiteralValue(value)) : [],
    minimum: Object.prototype.hasOwnProperty.call(schema, "minimum") ? schema.minimum : null,
    maximum: Object.prototype.hasOwnProperty.call(schema, "maximum") ? schema.maximum : null,
    minLength: Object.prototype.hasOwnProperty.call(schema, "minLength") ? schema.minLength : null,
    maxLength: Object.prototype.hasOwnProperty.call(schema, "maxLength") ? schema.maxLength : null,
    note
  };
}

function renderSchemaType(schema, options, level) {
  const normalizedSchema = isRecord(schema) ? schema : {};
  const literalType = renderLiteralType(normalizedSchema, options);
  if (literalType) {
    return literalType;
  }

  const unionSchemas = resolveUnionSchemas(normalizedSchema);
  if (unionSchemas.length > 0) {
    return renderUnionType(unionSchemas, options, level);
  }

  if (isObjectSchema(normalizedSchema)) {
    return renderObjectType(normalizedSchema, options, level);
  }

  if (normalizedSchema.type === "array" || isRecord(normalizedSchema.items)) {
    return renderArrayType(normalizedSchema, options, level);
  }

  if (Array.isArray(normalizedSchema.type) && normalizedSchema.type.length > 0) {
    return renderUnionType(
      normalizedSchema.type.map((typeName) => ({ type: typeName })),
      options,
      level
    );
  }

  return mapPrimitiveType(normalizedSchema.type);
}

function renderLiteralType(schema, options) {
  if (Object.prototype.hasOwnProperty.call(schema, "const")) {
    return formatLiteralValue(schema.const);
  }

  if (Array.isArray(schema.enum) && schema.enum.length > 0) {
    const displayed = schema.enum.slice(0, options.maxEnumValues).map((value) => formatLiteralValue(value));
    if (schema.enum.length > displayed.length) {
      displayed.push("...");
    }
    return displayed.join(" | ");
  }

  return null;
}

function renderUnionType(schemas, options, level) {
  const displayed = schemas
    .slice(0, options.maxUnionVariants)
    .map((item) => renderSchemaType(item, options, level))
    .filter((item, index, values) => item.length > 0 && values.indexOf(item) === index);

  if (schemas.length > displayed.length) {
    displayed.push("...");
  }

  if (displayed.length === 0) {
    return "unknown";
  }

  const shouldRenderMultiline = !options.compact
    && level === 0
    && displayed.length > 1
    && displayed.some((item) => item.includes("\n") || item.startsWith("{"));

  if (!shouldRenderMultiline) {
    return displayed.join(" | ");
  }

  const lines = [];
  for (const [index, item] of displayed.entries()) {
    const itemLines = item.split("\n");
    if (index === 0) {
      lines.push(...itemLines);
      continue;
    }

    lines.push(`| ${itemLines[0]}`);
    lines.push(...itemLines.slice(1));
  }

  return lines.join("\n");
}

function renderObjectType(schema, options, level) {
  const properties = resolveSchemaProperties(schema);
  const required = new Set(Array.isArray(schema.required) ? schema.required : []);
  const entries = orderObjectEntries(properties, required);
  const displayedEntries = entries.slice(0, options.maxProperties);
  const additionalPropertiesType = resolveAdditionalPropertiesType(schema, options, level + 1);

  if (displayedEntries.length === 0) {
    if (additionalPropertiesType) {
      return `Record<string, ${additionalPropertiesType}>`;
    }
    return "{}";
  }

  if (level >= options.maxDepth) {
    return additionalPropertiesType
      ? `{ ${displayedEntries.length > 0 ? "..." : `[key: string]: ${additionalPropertiesType}` } }`
      : "{ ... }";
  }

  if (options.compact) {
    const parts = displayedEntries.map(([name, definition, isRequired]) =>
      `${formatPropertyName(name)}${isRequired ? "" : "?"}: ${renderSchemaType(definition, options, level + 1)}`
    );
    if (entries.length > displayedEntries.length) {
      parts.push("...");
    }
    if (additionalPropertiesType) {
      parts.push(`[key: string]: ${additionalPropertiesType}`);
    }
    return `{ ${parts.join("; ")} }`;
  }

  const lines = ["{"];
  const propertyIndentLevel = level + 1;
  for (const [name, definition, isRequired] of displayedEntries) {
    const renderedType = renderSchemaType(definition, options, propertyIndentLevel);
    lines.push(...formatObjectPropertyLines(name, isRequired, renderedType, options, propertyIndentLevel));
  }
  if (entries.length > displayedEntries.length) {
    lines.push(`${options.indent.repeat(propertyIndentLevel)}...`);
  }
  if (additionalPropertiesType) {
    lines.push(`${options.indent.repeat(propertyIndentLevel)}[key: string]: ${additionalPropertiesType};`);
  }
  lines.push(`${options.indent.repeat(level)}}`);
  return lines.join("\n");
}

function renderArrayType(schema, options, level) {
  const itemType = renderSchemaType(schema.items ?? {}, options, level);
  if (options.compact || !itemType.includes("\n")) {
    return shouldUseBracketArray(itemType) ? `${itemType}[]` : `Array<${itemType}>`;
  }

  const lines = itemType.split("\n");
  lines[0] = `Array<${lines[0]}`;
  lines[lines.length - 1] = `${lines[lines.length - 1]}>`;
  return lines.join("\n");
}

function resolveSchemaProperties(schema) {
  return isRecord(schema?.properties) ? schema.properties : {};
}

function resolveUnionSchemas(schema) {
  if (Array.isArray(schema.anyOf) && schema.anyOf.length > 0) {
    return schema.anyOf;
  }
  if (Array.isArray(schema.oneOf) && schema.oneOf.length > 0) {
    return schema.oneOf;
  }
  return [];
}

function isObjectSchema(schema) {
  return schema.type === "object"
    || isRecord(schema.properties)
    || isRecord(schema.additionalProperties)
    || schema.additionalProperties === true;
}

function resolveAdditionalPropertiesType(schema, options, level) {
  if (schema?.additionalProperties === true) {
    return "unknown";
  }
  if (isRecord(schema?.additionalProperties)) {
    return renderSchemaType(schema.additionalProperties, options, level);
  }
  return null;
}

function orderObjectEntries(properties, required) {
  const entries = Object.entries(properties);
  const requiredEntries = entries.filter(([name]) => required.has(name));
  const optionalEntries = entries.filter(([name]) => !required.has(name));
  return [
    ...requiredEntries.map(([name, definition]) => [name, definition, true]),
    ...optionalEntries.map(([name, definition]) => [name, definition, false])
  ];
}

function formatObjectPropertyLines(name, isRequired, renderedType, options, level) {
  const indent = options.indent.repeat(level);
  const propertyName = `${formatPropertyName(name)}${isRequired ? "" : "?"}`;
  const typeLines = renderedType.split("\n");

  if (typeLines.length === 1) {
    return [`${indent}${propertyName}: ${typeLines[0]};`];
  }

  const lines = [`${indent}${propertyName}: ${typeLines[0]}`];
  lines.push(...typeLines.slice(1));
  lines[lines.length - 1] = `${lines[lines.length - 1]};`;
  return lines;
}

function shouldUseBracketArray(itemType) {
  return /^[A-Za-z0-9_"'.]+(?: \| [A-Za-z0-9_"'.]+)*$/.test(itemType);
}

function mapPrimitiveType(typeName) {
  if (typeof typeName !== "string" || typeName.length === 0) {
    return "unknown";
  }

  switch (typeName) {
    case "string":
      return "string";
    case "integer":
      return "integer";
    case "number":
      return "number";
    case "boolean":
      return "boolean";
    case "null":
      return "null";
    case "object":
      return "{ ... }";
    case "array":
      return "unknown[]";
    default:
      return typeName;
  }
}

function formatPropertyName(name) {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name) ? name : JSON.stringify(name);
}

function formatLiteralValue(value) {
  if (typeof value === "string") {
    return JSON.stringify(value);
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (value === null) {
    return "null";
  }
  return JSON.stringify(value);
}

function formatInlineValue(value) {
  if (typeof value === "string") {
    return value;
  }

  return JSON.stringify(value);
}

function finalizeRenderedType(rendered, options) {
  let result = options.compact
    ? rendered.replace(/\s+/g, " ").trim()
    : rendered;

  if (options.truncateLength && result.length > options.truncateLength) {
    result = `${result.slice(0, Math.max(0, options.truncateLength - 3)).trimEnd()}...`;
  }

  return result;
}
