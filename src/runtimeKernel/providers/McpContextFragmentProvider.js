import { createContextFragment } from "../contracts/ContextFragments.js";
import { buildMcpContextXml } from "../renderers/RuntimeContextXmlRenderer.js";

const DEFAULT_CHANNELS = Object.freeze(["system", "follow_up"]);

export class McpContextFragmentProvider {
  constructor(options = {}) {
    this.fragmentId = options.fragmentId ?? "mcp_context";
    this.title = options.title ?? "MCP Context";
    this.priority = Number.isFinite(options.priority) ? options.priority : 170;
    this.channels = Array.isArray(options.channels) ? options.channels : DEFAULT_CHANNELS;
  }

  async buildFragment(input = {}) {
    if (!(Array.isArray(input.mcpContext?.servers) && input.mcpContext.servers.length > 0)) {
      return null;
    }

    return createContextFragment({
      fragmentId: this.fragmentId,
      title: this.title,
      summary: input.mcpContext.summary,
      xml: buildMcpContextXml(input.mcpContext),
      priority: this.priority,
      channels: this.channels
    });
  }
}
