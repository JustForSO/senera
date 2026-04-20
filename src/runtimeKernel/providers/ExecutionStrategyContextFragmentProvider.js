import { createContextFragment } from "../contracts/ContextFragments.js";
import { buildExecutionStrategyContextXml } from "../renderers/RuntimeContextXmlRenderer.js";

const DEFAULT_CHANNELS = Object.freeze(["system", "follow_up"]);

export class ExecutionStrategyContextFragmentProvider {
  constructor(options = {}) {
    this.fragmentId = options.fragmentId ?? "execution_strategy_context";
    this.title = options.title ?? "Execution Strategy";
    this.priority = Number.isFinite(options.priority) ? options.priority : 180;
    this.channels = Array.isArray(options.channels) ? options.channels : DEFAULT_CHANNELS;
  }

  async buildFragment(input = {}) {
    if (!input.executionStrategy || typeof input.executionStrategy.summary !== "string") {
      return null;
    }

    return createContextFragment({
      fragmentId: this.fragmentId,
      title: this.title,
      summary: input.executionStrategy.summary,
      xml: buildExecutionStrategyContextXml(input.executionStrategy),
      priority: this.priority,
      channels: this.channels
    });
  }
}
