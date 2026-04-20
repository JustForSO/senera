export class InMemoryMcpTransport {
  constructor(options = {}) {
    this.definition = options.definition;
    this.context = options.context ?? {};
    this.handler = options.handler;
    this.started = false;
    this.closed = false;
  }

  async start() {
    if (this.closed) {
      throw new Error(`MCP transport "${this.definition.serverId}" has already been closed.`);
    }

    this.started = true;
  }

  async request(method, params = {}) {
    await this.start();
    if (typeof this.handler !== "function") {
      throw new Error(`In-memory MCP transport "${this.definition.serverId}" requires a request handler.`);
    }

    return this.handler({
      method,
      params,
      definition: this.definition,
      context: this.context
    });
  }

  async notify(method, params = {}) {
    if (typeof this.handler === "function") {
      await this.handler({
        method,
        params,
        notification: true,
        definition: this.definition,
        context: this.context
      });
    }
  }

  async close() {
    this.closed = true;
  }
}
