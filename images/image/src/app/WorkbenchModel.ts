import { exportSceneToSvgString } from "@/render/SvgExporter";
import { buildSceneQueryExamples, getDefaultFocusObjectId, type SceneQueryExample } from "@/query/SceneQueryExamples";
import { compareSceneObjectsForRender, isConnectorObject, isContainerObject } from "@/spatial/ObjectSemantics";
import { SceneIndex, SceneMemory } from "@/store/SceneStore";

export type QueryExample = SceneQueryExample;
export { isConnectorObject, isContainerObject, getDefaultFocusObjectId };

export function buildQueryExamples(selectedObjectId: string | undefined): QueryExample[] {
  return buildSceneQueryExamples(SceneMemory, SceneIndex.profile, selectedObjectId);
}

export const ExportedSceneSvg = exportSceneToSvgString(SceneMemory.scene);
export const OrderedSceneObjects = [...SceneMemory.scene.objects].sort(compareSceneObjectsForRender);
export const EventCountByObjectId = new Map(SceneMemory.scene.objects.map((sceneObject) => [sceneObject.id, SceneIndex.getEventsForObject(sceneObject.id).length]));
export const SceneRuntimeStats = SceneIndex.getStats();
