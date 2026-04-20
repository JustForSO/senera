import {
  buildSchemaFieldSummaries,
  buildSchemaTypeSignatures
} from "../../jsonSchema/index.js";
import {
  buildRuntimeIntentLines,
  buildRuntimeIntentSummary,
  createRuntimeIntentProfile,
  mergeRuntimeIntentProfiles
} from "../../runtimeKernel/contracts/RuntimeIntentProfile.js";
import {
  createRuntimeToolContract,
  mergeRuntimeToolContracts
} from "../../runtimeKernel/contracts/RuntimeToolContract.js";

export function normalizeDiscoveredMcpTool(server, tool) {
  const toolHints = resolveToolHints(server, tool.name);
  const exposedName = buildExposedToolName(server, tool.name);
  const inputSchema = normalizeSchema(tool.inputSchema, false);
  const inputTypeSignatures = buildSchemaTypeSignatures(inputSchema, {
    aliasName: "Input"
  });
  const inputFields = buildSchemaFieldSummaries(inputSchema);
  const requiredInputs = Array.isArray(inputSchema.required)
    ? [...inputSchema.required].sort((left, right) => left.localeCompare(right))
    : [];
  const optionalInputs = Object.keys(inputSchema.properties ?? {})
    .filter((name) => !requiredInputs.includes(name))
    .sort((left, right) => left.localeCompare(right));
  const contract = inferMcpRuntimeToolContract(server, tool, toolHints.runtimeContract);
  const intent = buildMcpRuntimeIntent(server, tool, toolHints, contract);

  return {
    name: exposedName,
    title: normalizeString(toolHints.title, tool.title ?? tool.name),
    description: normalizeString(toolHints.description, tool.description ?? `MCP tool "${tool.name}" exposed by server "${server.serverId}".`),
    remoteToolName: tool.name,
    keywords: uniqueStrings([
      ...(Array.isArray(server.metadata.keywords) ? server.metadata.keywords : []),
      ...(Array.isArray(toolHints.keywords) ? toolHints.keywords : []),
      ...tokenizeToolName(tool.name)
    ]),
    inputSchema,
    inputTypeSignature: inputTypeSignatures.detailed,
    inputTypeSummary: inputTypeSignatures.compact,
    inputFields,
    requiredInputFields: inputFields.filter((field) => field.required),
    optionalInputFields: inputFields.filter((field) => !field.required),
    outputsSchema: buildMcpOutputsSchema(toolHints.outputsSchema),
    requiredInputs,
    optionalInputs,
    whenToUse: uniqueStrings([
      ...(Array.isArray(server.metadata.whenToUse) ? server.metadata.whenToUse : []),
      ...(Array.isArray(toolHints.whenToUse) ? toolHints.whenToUse : []),
      `Use when server "${server.serverId}" is the right external source for this operation.`
    ]),
    whenNotToUse: uniqueStrings([
      ...(Array.isArray(server.metadata.whenNotToUse) ? server.metadata.whenNotToUse : []),
      ...(Array.isArray(toolHints.whenNotToUse) ? toolHints.whenNotToUse : [])
    ]),
    successCriteria: uniqueStrings([
      ...(Array.isArray(server.metadata.successCriteria) ? server.metadata.successCriteria : []),
      ...(Array.isArray(toolHints.successCriteria) ? toolHints.successCriteria : []),
      "Returns structured MCP call outputs."
    ]),
    contract,
    intent: {
      ...intent,
      summary: buildRuntimeIntentSummary(intent),
      lines: buildRuntimeIntentLines(intent)
    },
    artifacts: {
      enabled: false,
      allowedKinds: [],
      maxCount: null,
      summary: "No artifacts."
    },
    annotations: normalizeAnnotations(tool.annotations),
    skillMarkdown: typeof toolHints.skillMarkdown === "string" ? toolHints.skillMarkdown : ""
  };
}

export function buildExposedToolName(server, remoteToolName) {
  const prefix = normalizeString(server.exposure?.namePrefix, server.serverId);
  const normalizedPrefix = normalizeToolNameSegment(prefix);
  const normalizedRemote = normalizeRemoteToolName(remoteToolName);
  return `${normalizedPrefix}.${normalizedRemote}`;
}

export function buildMcpExecutionOutputs(server, tool, result) {
  const content = Array.isArray(result?.content) ? result.content.map((item) => normalizeContentItem(item)) : [];
  const structuredContent = isRecord(result?.structuredContent) ? result.structuredContent : {};

  return {
    mcpServerId: server.serverId,
    remoteToolName: tool.remoteToolName ?? tool.name,
    isError: Boolean(result?.isError),
    structuredContent,
    content
  };
}

function inferMcpRuntimeToolContract(server, tool, override) {
  const annotations = normalizeAnnotations(tool.annotations);
  const base = createRuntimeToolContract({
    domain: "mcp",
    category: annotations.readOnlyHint ? "retrieve" : "write",
    visibility: "prioritized",
    concurrency: annotations.readOnlyHint ? "parallel_safe" : "serialized",
    effects: {
      reads: ["mcp_remote_state"],
      writes: annotations.readOnlyHint ? [] : ["mcp_remote_state"],
      external: []
    },
    permissions: {
      network: "optional",
      filesystem: "none",
      shell: false
    },
    outputs: {
      primaryContent: "structured_outputs",
      structuredOutputs: true,
      artifacts: {
        enabled: false,
        allowedKinds: [],
        maxCount: null
      }
    },
    riskLevel: annotations.destructiveHint ? "high" : null
  });

  return mergeRuntimeToolContracts(base, server.metadata?.runtimeContract, override);
}

function buildMcpRuntimeIntent(server, tool, hints, contract) {
  return mergeRuntimeIntentProfiles(
    createRuntimeIntentProfile({
      labels: [buildExposedToolName(server, tool.name), tool.title ?? tool.name],
      subjects: uniqueStrings([
        ...tokenizeToolName(tool.name),
        ...(Array.isArray(hints.keywords) ? hints.keywords : []),
        ...(Array.isArray(server.metadata.keywords) ? server.metadata.keywords : [])
      ]),
      domains: ["mcp", server.serverId, contract?.domain, contract?.category],
      scenarios: uniqueStrings([
        tool.description,
        ...(Array.isArray(server.metadata.whenToUse) ? server.metadata.whenToUse : []),
        ...(Array.isArray(hints.whenToUse) ? hints.whenToUse : [])
      ]),
      operations: [contract?.category],
      stateScopes: [contract?.domain]
    }),
    server.metadata?.runtimeIntent,
    hints.runtimeIntent
  );
}

function normalizeAnnotations(annotations) {
  if (!isRecord(annotations)) {
    return {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false
    };
  }

  return {
    readOnlyHint: Boolean(annotations.readOnlyHint),
    destructiveHint: Boolean(annotations.destructiveHint),
    idempotentHint: Boolean(annotations.idempotentHint)
  };
}

function normalizeSchema(schema, allowUnknown) {
  if (!isRecord(schema)) {
    return {
      type: "object",
      properties: {},
      additionalProperties: allowUnknown
    };
  }

  return {
    type: "object",
    properties: isRecord(schema.properties) ? schema.properties : {},
    required: Array.isArray(schema.required) ? schema.required : [],
    additionalProperties: schema.additionalProperties ?? allowUnknown
  };
}

function buildMcpOutputsSchema(schema) {
  if (isRecord(schema)) {
    return schema;
  }

  return {
    type: "object",
    properties: {
      mcpServerId: { type: "string" },
      remoteToolName: { type: "string" },
      isError: { type: "boolean" },
      structuredContent: { type: "object", additionalProperties: true },
      content: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: true
        }
      }
    },
    required: ["mcpServerId", "remoteToolName", "isError", "structuredContent", "content"],
    additionalProperties: false
  };
}

function normalizeContentItem(item) {
  if (!isRecord(item)) {
    return {
      type: "unknown",
      value: item
    };
  }

  return {
    ...item
  };
}

function resolveToolHints(server, remoteToolName) {
  const hints = server.metadata?.toolHints?.[remoteToolName];
  return isRecord(hints) ? hints : {};
}

function tokenizeToolName(name) {
  return String(name ?? "")
    .split(/[^a-zA-Z0-9]+/)
    .map((token) => token.trim().toLowerCase())
    .filter((token) => token.length > 0);
}

function normalizeRemoteToolName(name) {
  return String(name ?? "")
    .split(".")
    .map((segment) => normalizeToolNameSegment(segment))
    .filter((segment) => segment.length > 0)
    .join(".");
}

function normalizeToolNameSegment(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function normalizeString(value, fallback) {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : fallback;
}

function uniqueStrings(values) {
  return [...new Set(
    (Array.isArray(values) ? values : [])
      .filter((value) => typeof value === "string" && value.trim().length > 0)
      .map((value) => value.trim())
  )];
}

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
