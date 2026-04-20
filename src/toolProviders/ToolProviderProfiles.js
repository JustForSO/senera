const TOOL_PROVIDER_PROFILES = Object.freeze({
  builtin: Object.freeze({
    kind: "builtin",
    source: "builtin",
    groupId: "runtime_tools",
    groupTitle: "Runtime Tools",
    groupDescription: "Built-in tools exposed directly by the runtime.",
    groupOrder: 100
  }),
  process_plugin: Object.freeze({
    kind: "process_plugin",
    source: "plugin",
    groupId: "external_plugins",
    groupTitle: "External Plugins",
    groupDescription: "Process-executed plugin tools registered through the plugin registry.",
    groupOrder: 200
  }),
  mcp: Object.freeze({
    kind: "mcp",
    source: "plugin",
    groupId: "connected_tools",
    groupTitle: "Connected Tools",
    groupDescription: "Tools exposed through connected MCP servers.",
    groupOrder: 220
  }),
  connected: Object.freeze({
    kind: "connected",
    source: "plugin",
    groupId: "connected_tools",
    groupTitle: "Connected Tools",
    groupDescription: "Tools exposed through connected external providers.",
    groupOrder: 210
  }),
  custom: Object.freeze({
    kind: "custom",
    source: "builtin",
    groupId: "runtime_tools",
    groupTitle: "Runtime Tools",
    groupDescription: "Built-in tools exposed directly by the runtime.",
    groupOrder: 100
  })
});

export function resolveToolProviderProfile(value = {}) {
  const descriptor = typeof value === "string" ? { kind: value } : value ?? {};
  const kind = typeof descriptor.kind === "string" && descriptor.kind.trim().length > 0
    ? descriptor.kind.trim()
    : inferProfileKind(descriptor);

  return TOOL_PROVIDER_PROFILES[kind] ?? TOOL_PROVIDER_PROFILES.custom;
}

export function createToolPresentationMetadata(input = {}) {
  const profile = resolveToolProviderProfile(input.provider);

  return {
    source: normalizeString(input.source, profile.source),
    groupId: normalizeString(input.groupId, profile.groupId),
    groupTitle: normalizeString(input.groupTitle, profile.groupTitle),
    groupDescription: normalizeString(input.groupDescription, profile.groupDescription),
    groupOrder: Number.isFinite(input.groupOrder) ? input.groupOrder : profile.groupOrder
  };
}

function normalizeString(value, fallback) {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : fallback;
}

function inferProfileKind(value = {}) {
  const source = typeof value?.source === "string" ? value.source.trim() : "";
  const transport = typeof value?.transport === "string" ? value.transport.trim() : "";

  if (source === "builtin" || transport === "inproc") {
    return "builtin";
  }
  if (transport === "child_process") {
    return "process_plugin";
  }
  if (source === "plugin") {
    return "connected";
  }

  return "custom";
}
