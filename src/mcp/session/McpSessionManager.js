import { McpClientSession } from "./McpClientSession.js";

export class McpSessionManager {
  constructor(options = {}) {
    this.serverRegistry = options.serverRegistry;
    this.transportRegistry = options.transportRegistry;
    this.projectRoot = options.projectRoot ?? process.cwd();
    this.clientInfo = options.clientInfo ?? {
      name: "xml-skill-runtime",
      version: "1.0.0"
    };
    this.initializeConfig = normalizeInitializeConfig(
      options.initializeConfig ?? options.initializeRequest
    );
    this.maxSessionIdleMs = options.maxSessionIdleMs ?? 300_000;
    this.inMemoryHandler = options.inMemoryHandler;
    this.sessionScopes = new Map();
  }

  async getSession(options = {}) {
    const sessionId = normalizeSessionId(options.sessionId);
    const serverId = requireServerId(options.serverId);
    await this.pruneIdleSessions();
    if (!this.sessionScopes.has(sessionId)) {
      this.sessionScopes.set(sessionId, new Map());
    }

    const scopedSessions = this.sessionScopes.get(sessionId);
    if (scopedSessions.has(serverId)) {
      return scopedSessions.get(serverId);
    }

    const definition = this.serverRegistry.get(serverId);
    const transport = this.transportRegistry.createTransport(definition, {
      sessionId,
      serverId,
      projectRoot: options.projectRoot ?? this.projectRoot,
      inMemoryHandler: options.inMemoryHandler ?? this.inMemoryHandler
    });
    const SessionClass = typeof options.sessionClass === "function"
      ? options.sessionClass
      : McpClientSession;
    const resolvedSession = new SessionClass({
      sessionId,
      definition,
      transport,
      clientInfo: this.clientInfo,
      initializeConfig: this.initializeConfig
    });
    scopedSessions.set(serverId, resolvedSession);
    return resolvedSession;
  }

  async listTools(options = {}) {
    const discovered = [];
    for (const definition of this.serverRegistry.list()) {
      const session = await this.getSession({
        ...options,
        serverId: definition.serverId
      });
      const tools = await session.listTools(options);
      discovered.push({
        server: definition,
        tools
      });
    }

    return discovered;
  }

  async listResources(options = {}) {
    const discovered = [];
    for (const definition of this.serverRegistry.list()) {
      const session = await this.getSession({
        ...options,
        serverId: definition.serverId
      });
      const resources = await session.listResources(options);
      discovered.push({
        server: definition,
        resources
      });
    }

    return discovered;
  }

  async listPrompts(options = {}) {
    const discovered = [];
    for (const definition of this.serverRegistry.list()) {
      const session = await this.getSession({
        ...options,
        serverId: definition.serverId
      });
      const prompts = await session.listPrompts(options);
      discovered.push({
        server: definition,
        prompts
      });
    }

    return discovered;
  }

  async callTool(options = {}) {
    const session = await this.getSession(options);
    return session.callTool(options.toolName, options.input ?? {});
  }

  async describeSessions() {
    const items = [];
    for (const [sessionId, scopedSessions] of this.sessionScopes.entries()) {
      for (const [serverId, session] of scopedSessions.entries()) {
        items.push({
          sessionId,
          serverId,
          initialized: Boolean(session.initialized),
          discoveredToolCount: Array.isArray(session.discoveryCache?.items)
            ? session.discoveryCache.items.length
            : 0,
          discoveredResourceCount: Array.isArray(session.resourceDiscoveryCache?.items)
            ? session.resourceDiscoveryCache.items.length
            : 0,
          discoveredPromptCount: Array.isArray(session.promptDiscoveryCache?.items)
            ? session.promptDiscoveryCache.items.length
            : 0,
          lastUsedAt: session.lastUsedAt ?? null
        });
      }
    }
    return items.sort((left, right) => left.serverId.localeCompare(right.serverId));
  }

  async disposeSession(sessionId) {
    const normalized = normalizeSessionId(sessionId);
    const scopedSessions = this.sessionScopes.get(normalized);
    if (!scopedSessions) {
      return;
    }

    for (const session of scopedSessions.values()) {
      await session.close();
    }
    this.sessionScopes.delete(normalized);
  }

  async disposeAll() {
    for (const sessionId of [...this.sessionScopes.keys()]) {
      await this.disposeSession(sessionId);
    }
  }

  async pruneIdleSessions() {
    if (!Number.isInteger(this.maxSessionIdleMs) || this.maxSessionIdleMs <= 0) {
      return;
    }

    const now = Date.now();
    for (const [sessionId, scopedSessions] of this.sessionScopes.entries()) {
      const idleSessions = [...scopedSessions.entries()]
        .filter(([, session]) => (now - (session.lastUsedAt ?? now)) > this.maxSessionIdleMs);

      for (const [serverId, session] of idleSessions) {
        await session.close();
        scopedSessions.delete(serverId);
      }

      if (scopedSessions.size === 0) {
        this.sessionScopes.delete(sessionId);
      }
    }
  }
}

function normalizeSessionId(value) {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : "default";
}

function requireServerId(value) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error("MCP session resolution requires a non-empty serverId.");
  }

  return value.trim();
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
