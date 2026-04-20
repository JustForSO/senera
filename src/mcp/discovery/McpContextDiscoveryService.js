export class McpContextDiscoveryService {
  constructor(options = {}) {
    this.serverRegistry = options.serverRegistry;
    this.sessionManager = options.sessionManager;
  }

  async discoverContext(options = {}) {
    const contexts = [];

    for (const server of this.serverRegistry.list()) {
      const session = await this.sessionManager.getSession({
        ...options,
        serverId: server.serverId
      });
      const descriptor = await session.describeServer();
      const tools = await session.listTools(options);
      const resources = await session.listResources(options);
      const prompts = await session.listPrompts(options);

      contexts.push({
        server,
        serverInfo: descriptor.serverInfo,
        capabilities: descriptor.capabilities,
        tools: filterNamedItems(tools, server.exposure.includeTools, server.exposure.excludeTools, (item) => item?.name),
        resources: filterNamedItems(
          resources,
          server.exposure.includeResources,
          server.exposure.excludeResources,
          (item) => item?.uri ?? item?.name
        ),
        prompts: filterNamedItems(prompts, server.exposure.includePrompts, server.exposure.excludePrompts, (item) => item?.name)
      });
    }

    return contexts;
  }
}

function filterNamedItems(items, includeItems, excludeItems, resolveIdentity) {
  const include = new Set(Array.isArray(includeItems) ? includeItems : []);
  const exclude = new Set(Array.isArray(excludeItems) ? excludeItems : []);

  return (Array.isArray(items) ? items : []).filter((item) => {
    const identity = typeof resolveIdentity === "function" ? resolveIdentity(item) : null;
    if (typeof identity !== "string" || identity.trim().length === 0) {
      return false;
    }
    if (exclude.has(identity)) {
      return false;
    }
    if (include.size === 0) {
      return true;
    }

    return include.has(identity);
  });
}
