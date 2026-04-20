import { createContextFragment } from "../contracts/ContextFragments.js";
import { buildMemoryRoutingContextXml } from "../renderers/RuntimeContextXmlRenderer.js";

const DEFAULT_CHANNELS = Object.freeze(["system", "follow_up"]);

export class MemoryRoutingContextFragmentProvider {
  constructor(options = {}) {
    this.fragmentId = options.fragmentId ?? "memory_routing_context";
    this.title = options.title ?? "Memory Routing";
    this.priority = Number.isFinite(options.priority) ? options.priority : 140;
    this.channels = Array.isArray(options.channels) ? options.channels : DEFAULT_CHANNELS;
  }

  async buildFragment(input = {}) {
    const plan = input.memoryRouting;
    if (!plan?.primaryBankId && !(Array.isArray(plan?.candidateBankIds) && plan.candidateBankIds.length > 0)) {
      return null;
    }

    return createContextFragment({
      fragmentId: this.fragmentId,
      title: this.title,
      summary: plan.summary,
      xml: buildMemoryRoutingContextXml(plan),
      priority: this.priority,
      channels: this.channels
    });
  }
}
