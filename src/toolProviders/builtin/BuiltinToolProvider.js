import { compileJsonSchema } from "../../jsonSchema/index.js";
import { pluginExecutionResultSchema } from "../../pluginRegistry/PluginSchemas.js";
import {
  buildBuiltinToolRuntimeSummary,
  buildBuiltinToolSkillMarkdown,
  buildBuiltinToolSkillPromptContext
} from "../../runtimeTools/index.js";
import { createToolProviderBinding } from "../ToolProviderBinding.js";

const BUILTIN_PROVIDER_DESCRIPTOR = Object.freeze({
  kind: "builtin",
  transport: "inproc",
  sourceId: "runtime_builtin"
});

export class BuiltinToolProvider {
  constructor(options = {}) {
    this.providerId = "builtin_runtime";
    this.bindings = new Map(
      (Array.isArray(options.builtinTools) ? options.builtinTools : []).map((definition) => {
        const binding = normalizeBuiltinBinding(definition);
        return [binding.name, binding];
      })
    );
  }

  listBindings() {
    return [...this.bindings.values()];
  }
}

function normalizeBuiltinBinding(definition) {
  const summary = buildBuiltinToolRuntimeSummary(definition);
  const validators = {
    input: compileJsonSchema(definition.inputSchema),
    outputs: compileJsonSchema(definition.outputsSchema)
  };
  const skillMarkdown = definition.skillMarkdown ?? buildBuiltinToolSkillMarkdown(definition);

  return createToolProviderBinding({
    kind: "builtin",
    source: "builtin",
    name: definition.name,
    title: definition.title,
    description: definition.description,
    inputSchema: definition.inputSchema,
    outputsSchema: definition.outputsSchema,
    validators,
    summary,
    skillMarkdown,
    skillPrompt: {
      ...buildBuiltinToolSkillPromptContext(definition),
      skillMarkdown
    },
    provider: {
      ...BUILTIN_PROVIDER_DESCRIPTOR,
      remoteToolName: definition.name
    },
    execute: async (input, options = {}) => {
      const validatedInput = validators.input.parse(input, `${definition.name} input`);
      const rawResult = await definition.execute(validatedInput, options);
      const normalizedResult = normalizeBuiltinExecutionResult(rawResult, definition.name);
      const validatedOutputs = validators.outputs.parse(
        normalizedResult.outputs,
        `${definition.name} outputs`
      );

      return pluginExecutionResultSchema.parse({
        summary: normalizedResult.summary,
        outputs: validatedOutputs,
        artifacts: normalizedResult.artifacts
      });
    }
  });
}

function normalizeBuiltinExecutionResult(result, toolName) {
  if (!result || typeof result !== "object") {
    throw new Error(`Built-in tool "${toolName}" returned an invalid result envelope.`);
  }

  return {
    summary: typeof result.summary === "string" && result.summary.trim().length > 0
      ? result.summary.trim()
      : `Built-in tool "${toolName}" completed successfully.`,
    outputs: result.outputs ?? {},
    artifacts: Array.isArray(result.artifacts) ? result.artifacts : []
  };
}
