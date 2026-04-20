import { SceneRuntimeIndex } from "./SceneRuntimeIndex.js";

function buildSceneMemory(scene, events) {
  return { scene, events };
}

export function isSceneMemoryInput(input) {
  return "scene" in input && "events" in input;
}

export function resolveSceneRuntimeIndex(input, events = []) {
  if (input instanceof SceneRuntimeIndex) {
    return input;
  }

  return new SceneRuntimeIndex(isSceneMemoryInput(input) ? input : buildSceneMemory(input, events));
}
