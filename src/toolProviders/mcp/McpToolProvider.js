import { compileJsonSchema } from "../../jsonSchema/index.js";
import { pluginExecutionResultSchema } from "../../pluginRegistry/PluginSchemas.js";
import { buildRuntimeToolContractLines } from "../../runtimeKernel/contracts/RuntimeToolContract.js";
import {
  buildMcpExecutionOutputs,
  normalizeDiscoveredMcpTool
} from "../../mcp/tools/McpDiscoveredToolAdapter.js";
import { createToolProviderBinding } from "../ToolProviderBinding.js";

export class McpToolProvider {
  constructor(options = {}) {
    this.providerId = "mcp_tools";
    this.discoveryService = options.discoveryService;
    this.sessionManager = options.sessionManager;
    this.snapshots = new Map();
  }

  async refresh(options = {}) {
    const discoveredTools = await this.discoveryService.discoverTools(options);
    const bindings = discoveredTools.map(({ server, tool }) => createBinding({
      server,
      tool,
      executeTool: (input, executionOptions = {}) => this.sessionManager.callTool({
        sessionId: executionOptions.sessionId ?? options.sessionId,
        serverId: server.serverId,
        toolName: tool.name,
        input
      })
    }));

    this.snapshots.set(resolveSnapshotKey(options), bindings);
  }

  listBindings(options = {}) {
    return this.snapshots.get(resolveSnapshotKey(options)) ?? [];
  }
}

export function createMcpToolBinding(server, tool, executeTool) {
  return createBinding({
    server,
    tool,
    executeTool
  });
}

function createBinding(input) {
  const normalizedTool = normalizeDiscoveredMcpTool(input.server, input.tool);
  const validators = {
    input: compileJsonSchema(normalizedTool.inputSchema),
    outputs: compileJsonSchema(normalizedTool.outputsSchema)
  };

  return createToolProviderBinding({
    kind: "mcp",
    source: "plugin",
    name: normalizedTool.name,
    title: normalizedTool.title,
    description: normalizedTool.description,
    inputSchema: normalizedTool.inputSchema,
    outputsSchema: normalizedTool.outputsSchema,
    validators,
      summary: {
        name: normalizedTool.name,
        title: normalizedTool.title,
        description: normalizedTool.description,
        keywords: normalizedTool.keywords,
        runtime: "mcp",
        contract: normalizedTool.contract,
        intent: normalizedTool.intent,
        inputTypeSignature: normalizedTool.inputTypeSignature,
        inputTypeSummary: normalizedTool.inputTypeSummary,
        requiredInputs: normalizedTool.requiredInputs,
        optionalInputs: normalizedTool.optionalInputs,
      whenToUse: normalizedTool.whenToUse,
      whenNotToUse: normalizedTool.whenNotToUse,
      successCriteria: normalizedTool.successCriteria,
      artifacts: normalizedTool.artifacts,
      mcpServer: {
        serverId: input.server.serverId,
        title: input.server.title ?? input.server.serverId,
        transport: input.server.transport.type
      }
    },
    skillMarkdown: normalizedTool.skillMarkdown,
    skillPrompt: {
      name: normalizedTool.name,
      title: normalizedTool.title,
      description: normalizedTool.description,
      sections: [
        {
          title: "When To Use",
          items: normalizedTool.whenToUse
        },
        {
          title: "Avoid When",
          items: normalizedTool.whenNotToUse.length > 0
            ? normalizedTool.whenNotToUse
            : ["Avoid when a local runtime tool already provides the required data or mutation."]
        },
        {
          title: "Input Signature",
          format: "code",
          language: "ts",
          content: normalizedTool.inputTypeSignature
        },
        {
          title: "Required Inputs",
          items: normalizedTool.requiredInputFields.length > 0
            ? normalizedTool.requiredInputFields.map((field) => formatFieldPromptLine(field))
            : ["No required inputs."]
        },
        {
          title: "Optional Inputs",
          items: normalizedTool.optionalInputFields.length > 0
            ? normalizedTool.optionalInputFields.map((field) => formatFieldPromptLine(field))
            : ["No optional inputs."]
        },
        {
          title: "Execution Contract",
          items: buildRuntimeToolContractLines(normalizedTool.contract)
        },
        {
          title: "Intent Profile",
          items: normalizedTool.intent.lines
        },
        {
          title: "Success Criteria",
          items: normalizedTool.successCriteria
        }
      ],
      skillMarkdown: normalizedTool.skillMarkdown
    },
    provider: {
      kind: "mcp",
      transport: input.server.transport.type,
      sourceId: input.server.serverId,
      runtime: input.server.transport.type === "stdio" ? input.server.transport.command : null,
      server: input.server.serverId,
      remoteToolName: input.tool.name
    },
    execute: async (rawInput, options = {}) => {
      const validatedInput = validators.input.parse(rawInput, `${normalizedTool.name} input`);
      const rawResult = await input.executeTool(validatedInput, options);
      const outputs = buildMcpExecutionOutputs(input.server, normalizedTool, rawResult);
      const validatedOutputs = validators.outputs.parse(outputs, `${normalizedTool.name} outputs`);

      return pluginExecutionResultSchema.parse({
        summary: buildMcpExecutionSummary(input.server, normalizedTool, rawResult),
        outputs: validatedOutputs,
        artifacts: []
      });
    }
  });
}

function buildMcpExecutionSummary(server, tool, result) {
  if (typeof result?.summary === "string" && result.summary.trim().length > 0) {
    return result.summary.trim();
  }
  if (result?.isError) {
    return `MCP tool "${tool.remoteToolName}" on server "${server.serverId}" returned an error result.`;
  }

  return `MCP tool "${tool.remoteToolName}" completed successfully on server "${server.serverId}".`;
}

function resolveSnapshotKey(options) {
  return typeof options?.sessionId === "string" && options.sessionId.trim().length > 0
    ? options.sessionId.trim()
    : "default";
}

function formatFieldPromptLine(field) {
  const parts = [`${field.name}: ${field.type}`];
  if (field.defaultValue) {
    parts.push(`default ${field.defaultValue}`);
  }
  if (field.note) {
    parts.push(field.note);
  }
  return parts.join("; ");
}
