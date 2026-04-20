const DEFAULT_RUNTIME_TOOL_CONTRACT = Object.freeze({
  domain: "generic",
  category: "general",
  visibility: "prioritized",
  concurrency: "serialized",
  effects: {
    reads: [],
    writes: [],
    external: []
  },
  permissions: {
    network: "none",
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
  riskLevel: "low"
});

const PERSISTENT_STATE_RESOURCES = new Set([
  "scene_memory",
  "scene_memory_catalog",
  "memory_bank",
  "memory_bank_catalog",
  "mcp_remote_state",
  "artifact_store",
  "plugin_filesystem"
]);

const SESSION_STATE_RESOURCES = new Set([
  "scene_session",
  "memory_session"
]);

const VALID_VISIBILITY_VALUES = new Set(["always", "prioritized", "deferred"]);
const VALID_CONCURRENCY_VALUES = new Set(["parallel_safe", "serialized"]);
const VALID_NETWORK_VALUES = new Set(["none", "optional", "required"]);
const VALID_FILESYSTEM_VALUES = new Set(["none", "read", "write"]);
const VALID_RISK_LEVELS = new Set(["low", "moderate", "high"]);

export function createRuntimeToolContract(input = {}) {
  const contract = {
    domain: normalizeString(input.domain, DEFAULT_RUNTIME_TOOL_CONTRACT.domain),
    category: normalizeString(input.category, DEFAULT_RUNTIME_TOOL_CONTRACT.category),
    visibility: VALID_VISIBILITY_VALUES.has(input.visibility)
      ? input.visibility
      : DEFAULT_RUNTIME_TOOL_CONTRACT.visibility,
    concurrency: VALID_CONCURRENCY_VALUES.has(input.concurrency)
      ? input.concurrency
      : DEFAULT_RUNTIME_TOOL_CONTRACT.concurrency,
    effects: {
      reads: uniqueStrings(input.effects?.reads ?? input.reads),
      writes: uniqueStrings(input.effects?.writes ?? input.writes),
      external: uniqueStrings(input.effects?.external ?? input.external)
    },
    permissions: {
      network: VALID_NETWORK_VALUES.has(input.permissions?.network)
        ? input.permissions.network
        : DEFAULT_RUNTIME_TOOL_CONTRACT.permissions.network,
      filesystem: VALID_FILESYSTEM_VALUES.has(input.permissions?.filesystem)
        ? input.permissions.filesystem
        : DEFAULT_RUNTIME_TOOL_CONTRACT.permissions.filesystem,
      shell: Boolean(input.permissions?.shell)
    },
    outputs: {
      primaryContent: normalizeString(
        input.outputs?.primaryContent,
        DEFAULT_RUNTIME_TOOL_CONTRACT.outputs.primaryContent
      ),
      structuredOutputs: input.outputs?.structuredOutputs !== false,
      artifacts: {
        enabled: Boolean(input.outputs?.artifacts?.enabled),
        allowedKinds: uniqueStrings(input.outputs?.artifacts?.allowedKinds),
        maxCount: Number.isInteger(input.outputs?.artifacts?.maxCount)
          ? input.outputs.artifacts.maxCount
          : null
      }
    },
    riskLevel: VALID_RISK_LEVELS.has(input.riskLevel)
      ? input.riskLevel
      : null
  };
  const derived = deriveRuntimeToolContractFlags(contract);

  return {
    ...contract,
    riskLevel: contract.riskLevel ?? derived.riskLevel,
    derived,
    summary: buildRuntimeToolContractSummary({
      ...contract,
      riskLevel: contract.riskLevel ?? derived.riskLevel,
      derived
    })
  };
}

export function mergeRuntimeToolContracts(...contracts) {
  const merged = {
    ...DEFAULT_RUNTIME_TOOL_CONTRACT,
    effects: {
      ...DEFAULT_RUNTIME_TOOL_CONTRACT.effects
    },
    permissions: {
      ...DEFAULT_RUNTIME_TOOL_CONTRACT.permissions
    },
    outputs: {
      ...DEFAULT_RUNTIME_TOOL_CONTRACT.outputs,
      artifacts: {
        ...DEFAULT_RUNTIME_TOOL_CONTRACT.outputs.artifacts
      }
    }
  };

  for (const contract of contracts.filter(Boolean)) {
    if (typeof contract.domain === "string" && contract.domain.trim().length > 0) {
      merged.domain = contract.domain.trim();
    }
    if (typeof contract.category === "string" && contract.category.trim().length > 0) {
      merged.category = contract.category.trim();
    }
    if (VALID_VISIBILITY_VALUES.has(contract.visibility)) {
      merged.visibility = contract.visibility;
    }
    if (VALID_CONCURRENCY_VALUES.has(contract.concurrency)) {
      merged.concurrency = contract.concurrency;
    }

    merged.effects.reads = uniqueStrings([
      ...merged.effects.reads,
      ...(Array.isArray(contract.effects?.reads) ? contract.effects.reads : Array.isArray(contract.reads) ? contract.reads : [])
    ]);
    merged.effects.writes = uniqueStrings([
      ...merged.effects.writes,
      ...(Array.isArray(contract.effects?.writes) ? contract.effects.writes : Array.isArray(contract.writes) ? contract.writes : [])
    ]);
    merged.effects.external = uniqueStrings([
      ...merged.effects.external,
      ...(Array.isArray(contract.effects?.external) ? contract.effects.external : Array.isArray(contract.external) ? contract.external : [])
    ]);

    if (VALID_NETWORK_VALUES.has(contract.permissions?.network)) {
      merged.permissions.network = contract.permissions.network;
    }
    if (VALID_FILESYSTEM_VALUES.has(contract.permissions?.filesystem)) {
      merged.permissions.filesystem = contract.permissions.filesystem;
    }
    if (typeof contract.permissions?.shell === "boolean") {
      merged.permissions.shell = contract.permissions.shell;
    }

    if (typeof contract.outputs?.primaryContent === "string" && contract.outputs.primaryContent.trim().length > 0) {
      merged.outputs.primaryContent = contract.outputs.primaryContent.trim();
    }
    if (typeof contract.outputs?.structuredOutputs === "boolean") {
      merged.outputs.structuredOutputs = contract.outputs.structuredOutputs;
    }
    if (typeof contract.outputs?.artifacts?.enabled === "boolean") {
      merged.outputs.artifacts.enabled = contract.outputs.artifacts.enabled;
    }
    if (Array.isArray(contract.outputs?.artifacts?.allowedKinds)) {
      merged.outputs.artifacts.allowedKinds = uniqueStrings(contract.outputs.artifacts.allowedKinds);
    }
    if (Number.isInteger(contract.outputs?.artifacts?.maxCount)) {
      merged.outputs.artifacts.maxCount = contract.outputs.artifacts.maxCount;
    } else if (contract.outputs?.artifacts?.maxCount === null) {
      merged.outputs.artifacts.maxCount = null;
    }

    if (VALID_RISK_LEVELS.has(contract.riskLevel)) {
      merged.riskLevel = contract.riskLevel;
    }
  }

  return createRuntimeToolContract(merged);
}

export function deriveRuntimeToolContractFlags(contract = {}) {
  const reads = uniqueStrings(contract.effects?.reads);
  const writes = uniqueStrings(contract.effects?.writes);
  const external = uniqueStrings(contract.effects?.external);
  const touchesPersistentState = writes.some((value) => PERSISTENT_STATE_RESOURCES.has(value));
  const hasSessionStateWrites = writes.some((value) => SESSION_STATE_RESOURCES.has(value));
  const hasExternalSideEffects = external.length > 0
    || Boolean(contract.permissions?.shell)
    || contract.permissions?.network === "required"
    || contract.permissions?.filesystem === "write";
  const isReadOnly = writes.length === 0 && !hasExternalSideEffects;
  const mutationLevel = hasExternalSideEffects
    ? "external_effect"
    : touchesPersistentState
      ? "persistent_state"
      : hasSessionStateWrites
        ? "session_state"
        : "read_only";
  const riskLevel = hasExternalSideEffects
    ? "high"
    : touchesPersistentState
      ? "moderate"
      : "low";

  return {
    isReadOnly,
    touchesPersistentState,
    hasSessionStateWrites,
    hasExternalSideEffects,
    mutationLevel,
    riskLevel,
    reads,
    writes,
    external
  };
}

export function buildRuntimeToolContractSummary(contract = {}) {
  const normalized = contract.derived ? contract : createRuntimeToolContract(contract);
  const parts = [
    `${normalized.domain}/${normalized.category}`,
    formatEffectsSummary(normalized),
    `visibility ${normalized.visibility}`,
    `concurrency ${normalized.concurrency}`,
    formatPermissionSummary(normalized.permissions),
    normalized.outputs.artifacts.enabled
      ? formatArtifactSummary(normalized.outputs.artifacts)
      : "artifacts none",
    `risk ${normalized.riskLevel}`
  ].filter(Boolean);

  return parts.join("; ");
}

export function buildRuntimeToolContractLines(contract = {}) {
  const normalized = contract.derived ? contract : createRuntimeToolContract(contract);

  return [
    `Domain/category: ${normalized.domain} / ${normalized.category}.`,
    `${capitalize(normalized.derived.mutationLevel.replaceAll("_", " "))}.`,
    formatStateLine(normalized),
    `Visibility: ${normalized.visibility}.`,
    `Concurrency: ${normalized.concurrency}.`,
    `Permissions: network ${normalized.permissions.network}, filesystem ${normalized.permissions.filesystem}, shell ${normalized.permissions.shell ? "enabled" : "disabled"}.`,
    normalized.outputs.artifacts.enabled
      ? `Artifacts: ${formatArtifactSummary(normalized.outputs.artifacts).replace(/^artifacts /, "")}.`
      : "Artifacts: none.",
    `Risk level: ${normalized.riskLevel}.`
  ];
}

export function inferPluginRuntimeToolContract(manifest = {}) {
  const external = [];
  if (manifest.permissions?.network) {
    external.push("network");
  }
  if (manifest.permissions?.shell) {
    external.push("shell_process");
  }

  return createRuntimeToolContract({
    domain: "plugin",
    category: "external",
    visibility: "prioritized",
    concurrency: "serialized",
    effects: {
      reads: [
        "plugin_inputs",
        ...(manifest.permissions?.filesystem === "read" || manifest.permissions?.filesystem === "write"
          ? ["plugin_filesystem"]
          : [])
      ],
      writes: [
        ...(manifest.permissions?.filesystem === "write" ? ["plugin_filesystem"] : []),
        ...(manifest.artifacts?.enabled ? ["artifact_store"] : [])
      ],
      external
    },
    permissions: {
      network: manifest.permissions?.network ? "required" : "none",
      filesystem: VALID_FILESYSTEM_VALUES.has(manifest.permissions?.filesystem)
        ? manifest.permissions.filesystem
        : "none",
      shell: Boolean(manifest.permissions?.shell)
    },
    outputs: {
      primaryContent: manifest.artifacts?.enabled ? "artifact_descriptor" : "structured_outputs",
      structuredOutputs: true,
      artifacts: {
        enabled: Boolean(manifest.artifacts?.enabled),
        allowedKinds: Array.isArray(manifest.artifacts?.allowedKinds) ? manifest.artifacts.allowedKinds : [],
        maxCount: Number.isInteger(manifest.artifacts?.maxCount) ? manifest.artifacts.maxCount : null
      }
    }
  });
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

function formatEffectsSummary(contract) {
  const segments = [];

  if (contract.derived.reads.length > 0) {
    segments.push(`reads ${contract.derived.reads.join(", ")}`);
  }
  if (contract.derived.writes.length > 0) {
    segments.push(`writes ${contract.derived.writes.join(", ")}`);
  }
  if (contract.derived.external.length > 0) {
    segments.push(`external ${contract.derived.external.join(", ")}`);
  }

  return segments.length > 0 ? segments.join("; ") : "no state mutations";
}

function formatPermissionSummary(permissions = {}) {
  return `permissions network:${permissions.network ?? "none"} filesystem:${permissions.filesystem ?? "none"} shell:${permissions.shell ? "on" : "off"}`;
}

function formatArtifactSummary(artifacts = {}) {
  const kinds = Array.isArray(artifacts.allowedKinds) && artifacts.allowedKinds.length > 0
    ? artifacts.allowedKinds.join(", ")
    : "unknown";

  if (artifacts.maxCount === 1) {
    return `artifacts 1 ${kinds}`;
  }
  if (Number.isInteger(artifacts.maxCount) && artifacts.maxCount > 1) {
    return `artifacts up to ${artifacts.maxCount} ${kinds}`;
  }

  return `artifacts ${kinds}`;
}

function formatStateLine(contract) {
  const segments = [];
  if (contract.derived.reads.length > 0) {
    segments.push(`reads ${contract.derived.reads.join(", ")}`);
  }
  if (contract.derived.writes.length > 0) {
    segments.push(`writes ${contract.derived.writes.join(", ")}`);
  }
  if (contract.derived.external.length > 0) {
    segments.push(`external effects ${contract.derived.external.join(", ")}`);
  }

  return segments.length > 0
    ? `State effects: ${segments.join("; ")}.`
    : "State effects: none.";
}

function capitalize(value) {
  return typeof value === "string" && value.length > 0
    ? `${value[0].toUpperCase()}${value.slice(1)}`
    : value;
}
