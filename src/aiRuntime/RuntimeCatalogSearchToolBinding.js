import { compileJsonSchema, buildSchemaTypeSignatures } from "../jsonSchema/index.js";
import { pluginExecutionResultSchema } from "../pluginRegistry/index.js";
import { createToolProviderBinding } from "../toolProviders/index.js";
import {
  buildRuntimeIntentLines,
  buildRuntimeIntentSummary,
  buildRuntimeToolContractSummary,
  createRuntimeIntentProfile,
  createRuntimeToolContract
} from "../runtimeKernel/index.js";

const SEARCH_TOOL_NAME = "runtime.search_tools";

const RuntimeCatalogSearchInputSchema = Object.freeze({
  type: "object",
  properties: {
    query: {
      type: "string",
      minLength: 1
    },
    maxResults: {
      type: "integer",
      minimum: 1,
      maximum: 20
    }
  },
  required: ["query"],
  additionalProperties: false
});

const RuntimeCatalogSearchOutputSchema = Object.freeze({
  type: "object",
  properties: {
    query: {
      type: "string"
    },
    totalMatches: {
      type: "integer",
      minimum: 0
    },
    hiddenToolCount: {
      type: "integer",
      minimum: 0
    },
    matches: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          title: { type: "string" },
          description: { type: "string" },
          inputTypeSignature: { type: "string" },
          inputTypeSummary: { type: "string" },
          providerSummary: { type: "string" },
          contractSummary: { type: "string" },
          intentSummary: { type: "string" },
          requiredInputs: {
            type: "array",
            items: { type: "string" }
          },
          optionalInputs: {
            type: "array",
            items: { type: "string" }
          },
          whenToUse: {
            type: "array",
            items: { type: "string" }
          },
          whenNotToUse: {
            type: "array",
            items: { type: "string" }
          },
          successCriteria: {
            type: "array",
            items: { type: "string" }
          }
        },
        required: [
          "name",
          "title",
          "description",
          "inputTypeSignature",
          "inputTypeSummary",
          "providerSummary",
          "contractSummary",
          "intentSummary",
          "requiredInputs",
          "optionalInputs",
          "whenToUse",
          "whenNotToUse",
          "successCriteria"
        ],
        additionalProperties: false
      }
    }
  },
  required: ["query", "totalMatches", "hiddenToolCount", "matches"],
  additionalProperties: false
});

export function createRuntimeCatalogSearchToolBinding(options = {}) {
  if (options.enabled === false || typeof options.searchTools !== "function") {
    return null;
  }

  const name = normalizeName(options.name);
  const inputTypeSignature = buildSchemaTypeSignatures(RuntimeCatalogSearchInputSchema, {
    aliasName: "Input"
  });
  const validators = {
    input: compileJsonSchema(RuntimeCatalogSearchInputSchema),
    outputs: compileJsonSchema(RuntimeCatalogSearchOutputSchema)
  };
  const contract = createRuntimeToolContract({
    domain: "runtime",
    category: "discovery",
    concurrency: "parallel_safe",
    visibility: "always",
    effects: {
      reads: ["tool_catalog"],
      writes: []
    },
    outputs: {
      primaryContent: "structured_outputs"
    }
  });
  contract.summary = buildRuntimeToolContractSummary(contract);
  const intent = createRuntimeIntentProfile({
    labels: [name, "tool search", "capability discovery"],
    verbs: ["search", "discover", "find", "reveal", "查询", "发现", "检索"],
    subjects: ["tools", "capabilities", "tool schema", "tool catalog", "工具", "能力"],
    domains: ["runtime", "tooling", "orchestration"],
    scenarios: ["reveal additional tools when the initially visible tool set is insufficient"],
    operations: ["search", "discover"],
    stateScopes: ["runtime"]
  });
  intent.summary = buildRuntimeIntentSummary(intent);
  intent.lines = buildRuntimeIntentLines(intent);

  return createToolProviderBinding({
    kind: "builtin",
    source: "builtin",
    name,
    title: "Search Runtime Tools",
    description: "Search the runtime capability index and reveal the most relevant XML tools before acting.",
    inputSchema: RuntimeCatalogSearchInputSchema,
    outputsSchema: RuntimeCatalogSearchOutputSchema,
    validators,
    provider: {
      kind: "builtin",
      transport: "inproc",
      sourceId: "runtime_catalog"
    },
    summary: {
      groupId: "runtime_orchestration",
      groupTitle: "Runtime Orchestration",
      groupDescription: "Host-side orchestration and capability-discovery tools for the XML runtime.",
      groupOrder: 40,
      inputTypeSignature: inputTypeSignature.detailed,
      inputTypeSummary: inputTypeSignature.compact,
      requiredInputs: ["query"],
      optionalInputs: ["maxResults"],
      whenToUse: [
        "Use when the currently visible tool list does not clearly contain the right tool.",
        "Use when you need additional tool names, required inputs, and XML input signatures before acting."
      ],
      whenNotToUse: [
        "Do not use when a specific visible tool already matches the request and its required inputs are clear."
      ],
      successCriteria: [
        "Returns a ranked list of matching tools with input signatures and execution guidance."
      ],
      artifacts: {
        enabled: false,
        allowedKinds: [],
        maxCount: null,
        summary: "No artifacts."
      },
      contract,
      intent
    },
    skillPrompt: {
      name,
      title: "Search Runtime Tools",
      description: "Search the runtime capability index and reveal the most relevant XML tools before acting.",
      source: "builtin",
      groupId: "runtime_orchestration",
      groupTitle: "Runtime Orchestration",
      groupDescription: "Host-side orchestration and capability-discovery tools for the XML runtime.",
      groupOrder: 40,
      provider: {
        kind: "builtin",
        transport: "inproc",
        sourceId: "runtime_catalog",
        summary: "builtin; transport inproc; source runtime_catalog"
      },
      skillMarkdown: "",
      sections: [
        {
          title: "Input Signature",
          format: "code",
          language: "ts",
          content: inputTypeSignature.detailed
        },
        {
          title: "When To Use",
          items: [
            "Use when the visible tool set does not clearly contain the correct tool.",
            "Use before guessing tool names or XML argument structures."
          ]
        },
        {
          title: "Avoid When",
          items: [
            "Avoid when a specific visible tool already fits the task."
          ]
        }
      ]
    },
    execute: async (input, callOptions = {}) => {
      const validatedInput = validators.input.parse(input, `${name} input`);
      const rawOutputs = await options.searchTools(validatedInput.query, {
        ...callOptions,
        maxResults: validatedInput.maxResults ?? options.defaultMaxResults
      });
      const outputs = validators.outputs.parse(rawOutputs, `${name} outputs`);

      return pluginExecutionResultSchema.parse({
        summary: `Revealed ${outputs.matches.length} tool(s) for query "${outputs.query}".`,
        outputs,
        artifacts: []
      });
    }
  });
}

function normalizeName(value) {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : SEARCH_TOOL_NAME;
}
