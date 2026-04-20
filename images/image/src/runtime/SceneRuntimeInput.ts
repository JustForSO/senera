import { SceneRuntimeIndex } from "@/runtime/SceneRuntimeIndex";
import type { EventRecord, SceneIr, SceneMemory } from "@/spatial/SpatialIr";

export type SceneRuntimeSource = SceneIr | SceneMemory | SceneRuntimeIndex;

function buildSceneMemory(scene: SceneIr, events: EventRecord[]): SceneMemory {
  return { scene, events };
}

export function isSceneMemoryInput(input: SceneIr | SceneMemory): input is SceneMemory {
  return "scene" in input && "events" in input;
}

export function resolveSceneRuntimeIndex(input: SceneRuntimeSource, events: EventRecord[] = []): SceneRuntimeIndex {
  if (input instanceof SceneRuntimeIndex) {
    return input;
  }

  return new SceneRuntimeIndex(isSceneMemoryInput(input) ? input : buildSceneMemory(input, events));
}
