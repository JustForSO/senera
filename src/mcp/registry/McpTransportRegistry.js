import { InMemoryMcpTransport } from "../transport/InMemoryMcpTransport.js";
import { StdioMcpTransport } from "../transport/StdioMcpTransport.js";

export class McpTransportRegistry {
  constructor(options = {}) {
    this.factories = new Map([
      ["stdio", createDefaultTransportFactory((definition, context) => new StdioMcpTransport({
        definition,
        context
      }))],
      ["in_memory", createDefaultTransportFactory((definition, context) => new InMemoryMcpTransport({
        definition,
        context,
        handler: context.inMemoryHandler
      }))],
      ...normalizeFactories(options.factories)
    ]);
  }

  createTransport(definition, context = {}) {
    const type = definition?.transport?.type;
    const factory = this.factories.get(type);
    if (!factory) {
      throw new Error(`Unsupported MCP transport type "${type}".`);
    }

    return factory(definition, context);
  }
}

function normalizeFactories(factories) {
  if (!factories || typeof factories !== "object" || Array.isArray(factories)) {
    return [];
  }

  return Object.entries(factories)
    .filter(([, value]) => typeof value === "function")
    .map(([name, value]) => [name, createDefaultTransportFactory(value)]);
}

function createDefaultTransportFactory(factory) {
  return (definition, context) => factory(definition, context);
}
