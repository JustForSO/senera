import { getPluginEnabled } from "../../pluginRegistry/PluginEnvironment.js";
import {
  buildPluginRuntimeSummary,
  buildPluginSkillPromptSummary
} from "../../pluginRegistry/PluginPromptContext.js";
import { createToolProviderBinding } from "../ToolProviderBinding.js";

export class ProcessPluginToolProvider {
  constructor(options = {}) {
    this.providerId = "process_plugins";
    this.pluginRegistry = options.pluginRegistry;
    this.bindings = new Map(
      resolvePluginBindings(this.pluginRegistry).map((binding) => [binding.name, binding])
    );
  }

  listBindings() {
    return [...this.bindings.values()];
  }
}

export function createProcessPluginToolBinding(plugin, execute) {
  return createToolProviderBinding({
    kind: "plugin",
    source: "plugin",
    name: plugin.name,
    title: plugin.title,
    description: plugin.description,
    inputSchema: plugin.manifest.inputSchema,
    outputsSchema: plugin.manifest.outputsSchema,
    validators: plugin.validators,
    summary: {
      ...buildPluginRuntimeSummary(plugin.manifest),
      enabled: getPluginEnabled(plugin.config)
    },
    skillMarkdown: plugin.skillMarkdown,
    skillPrompt: {
      ...buildPluginSkillPromptSummary(plugin),
      skillMarkdown: plugin.skillMarkdown
    },
    provider: {
      kind: "process_plugin",
      transport: "child_process",
      sourceId: plugin.name,
      runtime: plugin.manifest.execution.runtime,
      remoteToolName: plugin.name
    },
    execute
  });
}

function resolvePluginBindings(pluginRegistry) {
  if (typeof pluginRegistry?.listToolBindings === "function") {
    return pluginRegistry.listToolBindings();
  }

  const summaries = typeof pluginRegistry?.list === "function" ? pluginRegistry.list() : [];
  return summaries.map((summary) => {
    const plugin = pluginRegistry.get(summary.name);
    return createProcessPluginToolBinding(
      plugin,
      (input, options = {}) => pluginRegistry.execute(plugin.name, input, options)
    );
  });
}
