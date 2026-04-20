import { createSceneInspectionTools } from "./categories/SceneInspectionTools.js";
import { createScenePersistenceTools } from "./categories/ScenePersistenceTools.js";
import { createSceneRetrievalTools } from "./categories/SceneRetrievalTools.js";

export function createSceneRuntimeTools(sceneMemoryService) {
  return [
    ...createScenePersistenceTools(sceneMemoryService),
    ...createSceneRetrievalTools(sceneMemoryService),
    ...createSceneInspectionTools(sceneMemoryService)
  ];
}
