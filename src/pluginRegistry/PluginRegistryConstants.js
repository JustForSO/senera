import { DEFAULT_OUTPUT_RUNTIME, resolveOutputServerConfig } from "../shared/OutputRuntime.js";

export const DEFAULT_PLUGIN_REGISTRY_OPTIONS = Object.freeze({
  pluginsDir: "plugins",
  outputsDir: DEFAULT_OUTPUT_RUNTIME.outputsDir,
  outputServer: Object.freeze(resolveOutputServerConfig())
});

export const DEFAULT_PLUGIN_FILE_NAMES = Object.freeze({
  manifest: "plugin.json",
  skillPrompt: "skill/PromptManifest.json",
  package: "package.json"
});

export const PLUGIN_ENV_FILE_NAMES = Object.freeze([".env", ".env.local"]);

export const PLUGIN_CONFIG_KEYS = Object.freeze({
  enabled: "ENABLED",
  timeoutMs: "TIMEOUT_MS"
});

export const DEFAULT_PLUGIN_TIMEOUT_MS = 30000;
export const PROCESS_ENTRY_PLACEHOLDER = "$ENTRY";
export const PROCESS_STDIO_CONFIGURATION = Object.freeze(["pipe", "pipe", "pipe"]);

export const RUNTIME_COMMAND_DEFAULTS = Object.freeze({
  python: "python",
  powershell: "pwsh"
});

export const RUNTIME_ENVIRONMENT_VARIABLES = Object.freeze({
  pythonBinary: "PYTHON_BIN",
  powershellBinary: "PWSH_BIN"
});
