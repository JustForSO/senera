export class McpToolDiscoveryService {
  constructor(options = {}) {
    this.serverRegistry = options.serverRegistry;
    this.sessionManager = options.sessionManager;
  }

  async discoverTools(options = {}) {
    const discoveries = await this.sessionManager.listTools(options);

    return discoveries.flatMap((discovery) => normalizeDiscoveredTools(discovery.server, discovery.tools));
  }
}

function normalizeDiscoveredTools(server, tools) {
  const include = new Set(server.exposure.includeTools);
  const exclude = new Set(server.exposure.excludeTools);

  return (Array.isArray(tools) ? tools : [])
    .filter((tool) => isIncluded(tool?.name, include, exclude))
    .map((tool) => ({
      server,
      tool
    }));
}

function isIncluded(name, include, exclude) {
  if (typeof name !== "string" || name.trim().length === 0) {
    return false;
  }
  if (exclude.has(name)) {
    return false;
  }
  if (include.size === 0) {
    return true;
  }

  return include.has(name);
}
