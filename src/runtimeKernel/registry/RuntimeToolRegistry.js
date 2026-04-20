import {
  createDefaultToolProviders,
  ToolProviderRegistry
} from "../../toolProviders/index.js";

export class RuntimeToolRegistry {
  constructor(options) {
    this.providerRegistry = options.providerRegistry ?? new ToolProviderRegistry({
      providers: Array.isArray(options.providers)
        ? options.providers
        : createDefaultToolProviders({
          builtinTools: options.builtinTools,
          pluginRegistry: options.pluginRegistry,
          mcpServerRegistry: options.mcpServerRegistry,
          mcpSessionManager: options.mcpSessionManager,
          mcpDiscoveryService: options.mcpDiscoveryService,
          additionalProviders: options.additionalProviders
        })
    });
  }

  async refresh(options = {}) {
    if (typeof this.providerRegistry.refresh === "function") {
      await this.providerRegistry.refresh(options);
    }
  }

  list(options = {}) {
    return this.providerRegistry.list(options);
  }

  get(name, options = {}) {
    return this.providerRegistry.get(name, options);
  }

  listSkillPrompts(names, options = {}) {
    return this.providerRegistry.listSkillPrompts(names, options);
  }

  async execute(name, input, options = {}) {
    return this.providerRegistry.execute(name, input, options);
  }
}
