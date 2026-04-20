import { BuiltinToolProvider } from "../builtin/BuiltinToolProvider.js";
import { McpToolProvider } from "../mcp/McpToolProvider.js";
import { ProcessPluginToolProvider } from "../process/ProcessPluginToolProvider.js";

export function createDefaultToolProviders(options = {}) {
  const providers = [
    new BuiltinToolProvider({
      builtinTools: options.builtinTools
    })
  ];

  if (options.pluginRegistry) {
    providers.push(new ProcessPluginToolProvider({
      pluginRegistry: options.pluginRegistry
    }));
  }

  if (options.mcpSessionManager && options.mcpDiscoveryService && options.mcpServerRegistry?.isEnabled()) {
    providers.push(new McpToolProvider({
      serverRegistry: options.mcpServerRegistry,
      sessionManager: options.mcpSessionManager,
      discoveryService: options.mcpDiscoveryService
    }));
  }

  if (Array.isArray(options.additionalProviders)) {
    providers.push(...options.additionalProviders.filter(Boolean));
  }

  return providers;
}
