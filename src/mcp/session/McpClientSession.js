export class McpClientSession {
  constructor(options = {}) {
    this.sessionId = options.sessionId ?? "default";
    this.definition = options.definition;
    this.transport = options.transport;
    this.clientInfo = options.clientInfo ?? {
      name: "xml-skill-runtime",
      version: "1.0.0"
    };
    this.initializeConfig = normalizeInitializeConfig(options.initializeConfig);
    this.initialized = false;
    this.initializePromise = null;
    this.initializeResult = null;
    this.discoveryCache = null;
    this.discoveryPromise = null;
    this.resourceDiscoveryCache = null;
    this.resourceDiscoveryPromise = null;
    this.promptDiscoveryCache = null;
    this.promptDiscoveryPromise = null;
    this.lastUsedAt = Date.now();
  }

  async initialize(force = false) {
    this.lastUsedAt = Date.now();
    if (this.initialized && !force) {
      return;
    }
    if (this.initializePromise) {
      return this.initializePromise;
    }

    this.initializePromise = (async () => {
      try {
        const result = await this.transport.request("initialize", {
          protocolVersion: this.initializeConfig.protocolVersion,
          clientInfo: this.clientInfo,
          capabilities: structuredClone(this.initializeConfig.capabilities)
        }, this.definition.lifecycle.initializeTimeoutMs);
        await this.transport.notify("notifications/initialized", {});
        this.initialized = true;
        this.initializeResult = result;
        return result;
      } catch (error) {
        this.initialized = false;
        this.initializeResult = null;
        throw error;
      } finally {
        this.initializePromise = null;
      }
    })();

    return this.initializePromise;
  }

  async listTools(options = {}) {
    return this.listDiscoveryItems({
      method: "tools/list",
      itemKey: "tools",
      cacheProperty: "discoveryCache",
      promiseProperty: "discoveryPromise",
      options
    });
  }

  async callTool(toolName, input = {}) {
    this.lastUsedAt = Date.now();
    await this.initialize();
    return this.transport.request("tools/call", {
      name: toolName,
      arguments: input
    });
  }

  async listResources(options = {}) {
    return this.listDiscoveryItems({
      method: "resources/list",
      itemKey: "resources",
      cacheProperty: "resourceDiscoveryCache",
      promiseProperty: "resourceDiscoveryPromise",
      options,
      unsupportedValue: []
    });
  }

  async listPrompts(options = {}) {
    return this.listDiscoveryItems({
      method: "prompts/list",
      itemKey: "prompts",
      cacheProperty: "promptDiscoveryCache",
      promiseProperty: "promptDiscoveryPromise",
      options,
      unsupportedValue: []
    });
  }

  async describeServer() {
    const result = await this.initialize();
    return {
      serverInfo: isRecord(result?.serverInfo) ? structuredClone(result.serverInfo) : {},
      capabilities: isRecord(result?.capabilities) ? structuredClone(result.capabilities) : {}
    };
  }

  async close() {
    this.initialized = false;
    this.initializePromise = null;
    this.initializeResult = null;
    this.discoveryCache = null;
    this.discoveryPromise = null;
    this.resourceDiscoveryCache = null;
    this.resourceDiscoveryPromise = null;
    this.promptDiscoveryCache = null;
    this.promptDiscoveryPromise = null;
    await this.transport.close();
  }

  async listDiscoveryItems(input = {}) {
    this.lastUsedAt = Date.now();
    const forceRefresh = input.options?.forceRefresh === true;
    const refreshTtlMs = this.definition.discovery.refreshTtlMs;
    if (!forceRefresh && isFreshDiscovery(this[input.cacheProperty], refreshTtlMs)) {
      return this[input.cacheProperty].items;
    }
    if (this[input.promiseProperty]) {
      return this[input.promiseProperty];
    }

    this[input.promiseProperty] = (async () => {
      try {
        await this.initialize();
        const items = [];
        let cursor = null;

        while (true) {
          let result;
          try {
            result = await this.transport.request(input.method, cursor ? { cursor } : {});
          } catch (error) {
            if (input.unsupportedValue !== undefined && isUnsupportedMethodError(error)) {
              const unsupportedItems = structuredClone(input.unsupportedValue);
              this[input.cacheProperty] = {
                items: unsupportedItems,
                ...(input.itemKey === "tools" ? { tools: unsupportedItems } : {}),
                refreshedAt: Date.now(),
                unsupported: true
              };
              return this[input.cacheProperty].items;
            }
            throw error;
          }

          const batch = Array.isArray(result?.[input.itemKey]) ? result[input.itemKey] : [];
          items.push(...batch);
          cursor = typeof result?.nextCursor === "string" && result.nextCursor.length > 0
            ? result.nextCursor
            : null;
          if (!cursor) {
            break;
          }
        }

        this[input.cacheProperty] = {
          items,
          ...(input.itemKey === "tools" ? { tools: items } : {}),
          refreshedAt: Date.now()
        };
        return items;
      } finally {
        this[input.promiseProperty] = null;
      }
    })();

    return this[input.promiseProperty];
  }
}

function isFreshDiscovery(cache, refreshTtlMs) {
  return Boolean(cache)
    && Number.isInteger(refreshTtlMs)
    && refreshTtlMs > 0
    && (Date.now() - cache.refreshedAt) <= refreshTtlMs;
}

function isUnsupportedMethodError(error) {
  const message = String(error?.message ?? error ?? "").toLowerCase();
  return message.includes("method not found")
    || message.includes("code -32601");
}

function normalizeInitializeConfig(value) {
  return {
    protocolVersion: typeof value?.protocolVersion === "string" && value.protocolVersion.trim().length > 0
      ? value.protocolVersion.trim()
      : "2024-11-05",
    capabilities: isRecord(value?.capabilities)
      ? structuredClone(value.capabilities)
      : {}
  };
}

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
