import { createToolPresentationMetadata, resolveToolProviderProfile } from "./ToolProviderProfiles.js";

const DEFAULT_PROVIDER_DESCRIPTOR = Object.freeze({
  kind: "custom",
  transport: "inproc",
  sourceId: "runtime",
  runtime: null,
  server: null,
  remoteToolName: null
});

export function createToolProviderDescriptor(input = {}) {
  const profile = resolveToolProviderProfile(input);
  const descriptor = {
    kind: normalizeString(input.kind, profile.kind ?? DEFAULT_PROVIDER_DESCRIPTOR.kind),
    source: normalizeString(input.source, profile.source),
    transport: normalizeString(input.transport, DEFAULT_PROVIDER_DESCRIPTOR.transport),
    sourceId: normalizeString(input.sourceId, DEFAULT_PROVIDER_DESCRIPTOR.sourceId),
    runtime: normalizeOptionalString(input.runtime),
    server: normalizeOptionalString(input.server),
    remoteToolName: normalizeOptionalString(input.remoteToolName)
  };

  return Object.freeze({
    ...descriptor,
    summary: buildToolProviderSummary(descriptor)
  });
}

export function createToolProviderBinding(input = {}) {
  const name = requireString(input.name, "Tool provider binding name");
  const title = normalizeString(input.title, name);
  const description = normalizeOptionalString(input.description) ?? "";
  const provider = createToolProviderDescriptor({
    ...input.provider,
    source: input.source
  });
  const presentation = createToolPresentationMetadata({
    ...(isRecord(input.summary) ? input.summary : {}),
    source: input.source,
    provider
  });
  const summary = {
    ...(isRecord(input.summary) ? input.summary : {}),
    name,
    title,
    description,
    ...presentation,
    provider
  };
  const skillPrompt = normalizeSkillPrompt(input.skillPrompt, {
    name,
    title,
    description,
    source: summary.source,
    groupId: summary.groupId,
    groupTitle: summary.groupTitle,
    groupDescription: summary.groupDescription,
    groupOrder: summary.groupOrder,
    provider
  });

  return {
    kind: normalizeString(input.kind, summary.source),
    name,
    title,
    description,
    source: summary.source,
    groupId: summary.groupId,
    groupTitle: summary.groupTitle,
    groupDescription: summary.groupDescription,
    groupOrder: summary.groupOrder,
    provider,
    inputSchema: input.inputSchema ?? {
      type: "object",
      properties: {},
      additionalProperties: false
    },
    outputsSchema: input.outputsSchema ?? {
      type: "object",
      properties: {},
      additionalProperties: true
    },
    validators: isRecord(input.validators) ? input.validators : {},
    summary,
    skillMarkdown: typeof input.skillMarkdown === "string" ? input.skillMarkdown : "",
    skillPrompt,
    execute: input.execute
  };
}

export function buildToolProviderSummary(provider = {}) {
  const parts = [
    normalizeString(provider.kind, DEFAULT_PROVIDER_DESCRIPTOR.kind),
    `transport ${normalizeString(provider.transport, DEFAULT_PROVIDER_DESCRIPTOR.transport)}`,
    `source ${normalizeString(provider.sourceId, DEFAULT_PROVIDER_DESCRIPTOR.sourceId)}`
  ];

  if (typeof provider.runtime === "string" && provider.runtime.trim().length > 0) {
    parts.push(`runtime ${provider.runtime.trim()}`);
  }
  if (typeof provider.server === "string" && provider.server.trim().length > 0) {
    parts.push(`server ${provider.server.trim()}`);
  }
  if (typeof provider.remoteToolName === "string" && provider.remoteToolName.trim().length > 0) {
    parts.push(`remote tool ${provider.remoteToolName.trim()}`);
  }

  return parts.join("; ");
}

function normalizeSkillPrompt(value, defaults) {
  if (!isRecord(value)) {
    return {
      ...defaults,
      sections: [],
      skillMarkdown: ""
    };
  }

  return {
    ...value,
    name: defaults.name,
    title: typeof value.title === "string" && value.title.trim().length > 0
      ? value.title.trim()
      : defaults.title,
    description: typeof value.description === "string"
      ? value.description
      : defaults.description,
    source: normalizeString(value.source, defaults.source),
    groupId: normalizeString(value.groupId, defaults.groupId),
    groupTitle: normalizeString(value.groupTitle, defaults.groupTitle),
    groupDescription: typeof value.groupDescription === "string"
      ? value.groupDescription
      : defaults.groupDescription,
    groupOrder: Number.isFinite(value.groupOrder) ? value.groupOrder : defaults.groupOrder,
    provider: defaults.provider,
    sections: Array.isArray(value.sections)
      ? value.sections.map((section) => normalizeSkillSection(section))
      : [],
    skillMarkdown: typeof value.skillMarkdown === "string"
      ? value.skillMarkdown
      : defaults.skillMarkdown ?? ""
  };
}

function normalizeSkillSection(section) {
  if (!isRecord(section)) {
    return {
      title: "",
      format: "bullets",
      language: "",
      content: "",
      items: []
    };
  }

  return {
    ...section,
    title: typeof section.title === "string" ? section.title : "",
    format: typeof section.format === "string" && section.format.trim().length > 0
      ? section.format.trim()
      : "bullets",
    language: typeof section.language === "string" ? section.language : "",
    content: typeof section.content === "string" ? section.content : "",
    items: Array.isArray(section.items) ? section.items : []
  };
}

function requireString(value, label) {
  const normalized = normalizeOptionalString(value);
  if (!normalized) {
    throw new Error(`${label} must be a non-empty string.`);
  }
  return normalized;
}

function normalizeString(value, fallback) {
  const normalized = normalizeOptionalString(value);
  return normalized ?? fallback;
}

function normalizeOptionalString(value) {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
