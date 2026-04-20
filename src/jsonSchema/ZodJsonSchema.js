import { zodToJsonSchema } from "zod-to-json-schema";

export function zodSchemaToJsonSchema(schema, options = {}) {
  const originalWarn = console.warn;
  console.warn = (...argumentsList) => {
    const [firstArgument] = argumentsList;
    if (typeof firstArgument === "string" && firstArgument.startsWith("Recursive reference detected at ")) {
      return;
    }
    originalWarn(...argumentsList);
  };

  try {
    return zodToJsonSchema(schema, {
      $refStrategy: "none",
      ...options
    });
  } finally {
    console.warn = originalWarn;
  }
}
