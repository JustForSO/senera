import { createContextFragment } from "../contracts/ContextFragments.js";
import { buildToolExposureContextXml } from "../renderers/RuntimeContextXmlRenderer.js";

const DEFAULT_CHANNELS = Object.freeze(["system", "follow_up"]);

export class ToolExposureContextFragmentProvider {
  constructor(options = {}) {
    this.fragmentId = options.fragmentId ?? "tool_exposure_context";
    this.title = options.title ?? "Tool Exposure";
    this.priority = Number.isFinite(options.priority) ? options.priority : 160;
    this.channels = Array.isArray(options.channels) ? options.channels : DEFAULT_CHANNELS;
  }

  async buildFragment(input = {}) {
    const plan = input.toolExposure;
    if (!(Array.isArray(plan?.prioritizedToolNames) && plan.prioritizedToolNames.length > 0)) {
      return null;
    }

    return createContextFragment({
      fragmentId: this.fragmentId,
      title: this.title,
      summary: plan.summary,
      xml: buildToolExposureContextXml(plan),
      priority: this.priority,
      channels: this.channels
    });
  }
}
