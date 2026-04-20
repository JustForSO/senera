import { buildSceneContextXml } from "../../spatialMemory/index.js";
import { createContextFragment } from "../contracts/ContextFragments.js";

const DEFAULT_CHANNELS = Object.freeze(["system", "follow_up"]);

export class SceneContextFragmentProvider {
  constructor(options = {}) {
    this.fragmentId = options.fragmentId ?? "scene_context";
    this.title = options.title ?? "Scene Context";
    this.priority = Number.isFinite(options.priority) ? options.priority : 100;
    this.channels = Array.isArray(options.channels) ? options.channels : DEFAULT_CHANNELS;
  }

  async buildFragment(input = {}) {
    if (!input.sceneContext) {
      return null;
    }

    return createContextFragment({
      fragmentId: this.fragmentId,
      title: this.title,
      summary: input.sceneContext.summary,
      xml: buildSceneContextXml(input.sceneContext),
      priority: this.priority,
      channels: this.channels
    });
  }
}
