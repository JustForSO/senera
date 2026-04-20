import assert from "node:assert/strict";

import {
  buildSchemaFieldSummaries,
  renderJsonSchemaTypeAlias,
  renderJsonSchemaTypeExpression
} from "../src/index.js";
import {
  MemorySearchEntriesInputSchema,
  MemoryWriteEntryInputSchema
} from "../src/runtimeTools/memory/MemoryToolSchemas.js";
import { SceneSelectObjectsInputSchema } from "../src/runtimeTools/scene/SceneToolSchemas.js";

async function runCase(name, fn) {
  try {
    await fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    throw error;
  }
}

await runCase("renders compact TS-like signatures for simple object schemas", async () => {
  const signature = renderJsonSchemaTypeExpression({
    type: "object",
    properties: {
      text: {
        type: "string"
      },
      style: {
        type: "string",
        enum: ["identity", "upper", "lower"]
      },
      remember: {
        type: "boolean"
      }
    },
    required: ["text"],
    additionalProperties: false
  }, {
    compact: true
  });

  assert.equal(
    signature,
    '{ text: string; style?: "identity" | "upper" | "lower"; remember?: boolean }'
  );
});

await runCase("renders discriminated-union signatures for runtime schemas", async () => {
  const alias = renderJsonSchemaTypeAlias(SceneSelectObjectsInputSchema, "Input");

  assert.match(alias, /type Input =/);
  assert.match(alias, /mode: "reference";/);
  assert.match(alias, /mode: "offset";/);
  assert.match(alias, /distance: number;/);
  assert.match(alias, /rememberFocus\?: boolean;/);
});

await runCase("renders compact unions for memory retrieval schemas", async () => {
  const signature = renderJsonSchemaTypeExpression(MemorySearchEntriesInputSchema, {
    compact: true,
    truncateLength: 400
  });

  assert.match(signature, /mode: "hybrid"/);
  assert.match(signature, /mode: "recent"/);
  assert.match(signature, /mode: "linked"/);
  assert.match(signature, /importanceAtLeast\?: integer/);
});

await runCase("builds field summaries with TS-like field types", async () => {
  const fieldMap = new Map(
    buildSchemaFieldSummaries(MemoryWriteEntryInputSchema).map((field) => [field.name, field])
  );

  assert.equal(fieldMap.get("bankId")?.type, "string");
  assert.equal(fieldMap.get("importance")?.type, "integer");
  assert.equal(fieldMap.get("tags")?.type, "string[]");
  assert.match(fieldMap.get("links")?.type ?? "", /Array<\{/);
});

console.log("All JSON schema TypeScript checks passed.");
