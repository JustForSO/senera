import { join } from "node:path";

import { readOptionalText } from "../shared/FileSystem.js";
import {
  DEFAULT_PLUGIN_TIMEOUT_MS,
  PLUGIN_CONFIG_KEYS,
  PLUGIN_ENV_FILE_NAMES
} from "./PluginRegistryConstants.js";

export async function loadPluginEnvironment(pluginDir) {
  const merged = {};

  for (const fileName of PLUGIN_ENV_FILE_NAMES) {
    const content = await readOptionalText(join(pluginDir, fileName));
    if (!content) {
      continue;
    }

    Object.assign(merged, parseEnvironmentFile(content));
  }

  return merged;
}

export function buildProcessOverrides(manifest) {
  const prefix = resolveEnvironmentPrefix(manifest);
  const overrides = {};

  for (const [key, value] of Object.entries(process.env)) {
    if (!value || !key.startsWith(prefix)) {
      continue;
    }

    overrides[key.slice(prefix.length)] = value;
  }

  return overrides;
}

export function getPluginEnabled(config) {
  if (!config || typeof config !== "object" || !(PLUGIN_CONFIG_KEYS.enabled in config)) {
    return null;
  }

  return typeof config[PLUGIN_CONFIG_KEYS.enabled] === "boolean"
    ? config[PLUGIN_CONFIG_KEYS.enabled]
    : null;
}

export function getPluginTimeoutMs(config) {
  if (!config || typeof config !== "object" || !(PLUGIN_CONFIG_KEYS.timeoutMs in config)) {
    return DEFAULT_PLUGIN_TIMEOUT_MS;
  }

  const timeoutMs = config[PLUGIN_CONFIG_KEYS.timeoutMs];
  return typeof timeoutMs === "number" && Number.isFinite(timeoutMs)
    ? timeoutMs
    : DEFAULT_PLUGIN_TIMEOUT_MS;
}

function resolveEnvironmentPrefix(manifest) {
  const baseName = manifest.envPrefix || manifest.name.toUpperCase().replace(/[^A-Z0-9]/g, "_");
  return `${baseName}_`;
}

function parseEnvironmentFile(content) {
  const values = {};

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }

    const separatorIndex = line.indexOf("=");
    if (separatorIndex <= 0) {
      continue;
    }

    const key = line.slice(0, separatorIndex).trim();
    let value = line.slice(separatorIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    values[key] = value;
  }

  return values;
}
