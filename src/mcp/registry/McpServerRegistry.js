import { mcpRuntimeConfigSchema, mcpServerConfigSchema } from "../config/McpRuntimeConfig.js";

export class McpServerRegistry {
  constructor(options = {}) {
    const runtimeConfig = mcpRuntimeConfigSchema.parse(options.runtimeConfig ?? {});
    this.runtimeConfig = runtimeConfig;
    this.serverDefinitions = new Map(
      runtimeConfig.servers
        .filter((server) => server.enabled !== false)
        .map((server) => {
          const definition = mcpServerConfigSchema.parse(server);
          return [definition.serverId, definition];
        })
    );
  }

  list() {
    return [...this.serverDefinitions.values()]
      .sort((left, right) => left.serverId.localeCompare(right.serverId));
  }

  get(serverId) {
    const definition = this.serverDefinitions.get(serverId);
    if (!definition) {
      throw new Error(`Unknown MCP server "${serverId}".`);
    }

    return definition;
  }

  isEnabled() {
    return this.runtimeConfig.enabled !== false && this.serverDefinitions.size > 0;
  }
}

export function createMcpServerRegistry(runtimeConfig) {
  return new McpServerRegistry({
    runtimeConfig
  });
}
