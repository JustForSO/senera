import { buildMemoryBankContextXml } from "../../memoryBanks/index.js";
import { createContextFragment } from "../contracts/ContextFragments.js";

const DEFAULT_CHANNELS = Object.freeze(["system", "follow_up"]);

export class MemoryBankContextFragmentProvider {
  constructor(options = {}) {
    this.fragmentId = options.fragmentId ?? "memory_bank_context";
    this.title = options.title ?? "Memory Bank Context";
    this.priority = Number.isFinite(options.priority) ? options.priority : 120;
    this.channels = Array.isArray(options.channels) ? options.channels : DEFAULT_CHANNELS;
  }

  async buildFragment(input = {}) {
    if (!input.memoryBankContext) {
      return null;
    }

    return createContextFragment({
      fragmentId: this.fragmentId,
      title: this.title,
      summary: input.memoryBankContext.summary,
      xml: buildMemoryBankContextXml(input.memoryBankContext),
      priority: this.priority,
      channels: this.channels
    });
  }
}
