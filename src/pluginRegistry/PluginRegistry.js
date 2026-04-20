import { readdir } from "node:fs/promises";
import { join, resolve } from "node:path";

import { resolveOutputServerConfig } from "../shared/OutputRuntime.js";
import { loadRuntimeConfig } from "../shared/RuntimeConfig.js";
import { resolveWorkspacePath } from "../shared/WorkspacePaths.js";
import { LocalArtifactStore } from "./ArtifactStore.js";
import { getPluginEnabled } from "./PluginEnvironment.js";
import { loadRegisteredPlugin } from "./PluginManifestLoader.js";
import { executeProcessPlugin } from "./PluginProcessExecutor.js";
import { DEFAULT_PLUGIN_REGISTRY_OPTIONS } from "./PluginRegistryConstants.js";
import { pluginExecutionResultSchema } from "./PluginSchemas.js";
import { createProcessPluginToolBinding } from "../toolProviders/process/ProcessPluginToolProvider.js";

export class PluginRegistry {
  constructor(runtimeContext, plugins, artifactStore) {
    this.runtimeContext = runtimeContext;
    this.plugins = plugins;
    this.artifactStore = artifactStore;
  }

  static async load(options) {
    const projectRoot = resolve(options.projectRoot);
    const runtimeConfig = loadRuntimeConfig(projectRoot);
    const normalizedOptions = normalizeRegistryOptions(options, runtimeConfig);
    const pluginsDirectory = resolve(projectRoot, normalizedOptions.pluginsDir);
    const outputsDir = resolveWorkspacePath(projectRoot, normalizedOptions.outputsDir);
    const runtimeContext = {
      projectRoot,
      outputsDir,
      timeZone: normalizedOptions.timeZone,
      outputServer: normalizedOptions.outputServer
    };
    const plugins = await loadPluginsFromDirectory(pluginsDirectory, projectRoot);
    const artifactStore = new LocalArtifactStore(
      outputsDir,
      normalizedOptions.outputServer,
      normalizedOptions.timeZone
    );

    return new PluginRegistry(runtimeContext, plugins, artifactStore);
  }

  list() {
    return this.listToolBindings().map((binding) => binding.summary);
  }

  listSkillPrompts(names) {
    if (!Array.isArray(names) || names.length === 0) {
      return [];
    }

    return this.listToolBindings(names).map((binding) => binding.skillPrompt);
  }

  buildSystemPromptContext(options = {}) {
    const plugins = options.plugins ?? this.list();
    const candidateToolSkills = options.candidateToolSkills
      ?? options.candidatePluginSkills
      ?? this.listSkillPrompts(options.candidateToolNames ?? options.candidatePluginNames);

    return {
      timeZone: options.timeZone ?? this.runtimeContext.timeZone,
      outputServer: options.outputServer ?? this.runtimeContext.outputServer,
      tools: plugins,
      candidateToolSkills
    };
  }

  get(name) {
    const plugin = this.plugins.get(name);
    if (!plugin) {
      throw new Error(`Unknown plugin "${name}".`);
    }
    return plugin;
  }

  async execute(name, input, options = {}) {
    const plugin = this.get(name);
    assertPluginEnabled(plugin);

    const validatedInput = plugin.validators.input.parse(input, `${plugin.name} input`);
    const processResult = await executeProcessPlugin(
      this.runtimeContext,
      plugin,
      validatedInput,
      options.callId
    );
    const validatedOutputs = plugin.validators.outputs.parse(
      processResult.outputs ?? {},
      `${plugin.name} outputs`
    );
    const artifacts = await this.artifactStore.writeDrafts(plugin, processResult.artifactDrafts);

    return pluginExecutionResultSchema.parse({
      summary: processResult.summary,
      outputs: validatedOutputs,
      artifacts
    });
  }

  resolvePluginsByName(names) {
    if (!Array.isArray(names) || names.length === 0) {
      return [];
    }

    return names.map((name) => this.get(name));
  }

  listToolBindings(names) {
    const plugins = Array.isArray(names) && names.length > 0
      ? this.resolvePluginsByName(names)
      : [...this.plugins.values()].sort((left, right) => left.name.localeCompare(right.name));

    return plugins.map((plugin) => createProcessPluginToolBinding(
      plugin,
      (input, options = {}) => this.execute(plugin.name, input, options)
    ));
  }
}

export async function loadPluginRegistry(options) {
  return PluginRegistry.load(options);
}

function normalizeRegistryOptions(options, runtimeConfig) {
  return {
    pluginsDir: options.pluginsDir ?? DEFAULT_PLUGIN_REGISTRY_OPTIONS.pluginsDir,
    outputsDir: options.outputsDir ?? runtimeConfig.outputsDir,
    timeZone: options.timeZone ?? runtimeConfig.timeZone,
    outputServer: resolveOutputServerConfig({
      ...runtimeConfig.server,
      ...(options.outputServer ?? {})
    })
  };
}

async function loadPluginsFromDirectory(pluginsDirectory, projectRoot) {
  const directoryEntries = await readdir(pluginsDirectory, { withFileTypes: true });
  const plugins = new Map();

  for (const entry of directoryEntries
    .filter((item) => item.isDirectory())
    .sort((left, right) => left.name.localeCompare(right.name))) {
    const sourceDir = join(pluginsDirectory, entry.name);
    const plugin = await loadRegisteredPlugin(sourceDir, {
      projectRoot
    });
    plugins.set(plugin.name, plugin);
  }

  return plugins;
}

function assertPluginEnabled(plugin) {
  if (getPluginEnabled(plugin.config) === false) {
    throw new Error(`Plugin "${plugin.name}" is disabled by configuration.`);
  }
}
