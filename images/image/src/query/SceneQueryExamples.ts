import { isConnectorObject, isContainerObject } from "@/spatial/ObjectSemantics";
import type { SceneMemory } from "@/spatial/SpatialIr";
import type { ResolvedSceneRuntimeProfile } from "@/runtime/SceneRuntimeProfile";

export interface SceneQueryExample {
  label: string;
  note: string;
  value: string;
}

export function buildOffsetQuery(reference: string, distance: number): string {
  return `What is ${distance} units right of ${reference}?`;
}

export function buildObjectEventQuery(reference: string): string {
  return `What happened to ${reference}?`;
}

export function buildGlobalEventQuery(): string {
  return "Show all events";
}

export function getDefaultFocusObjectId(sceneMemory: SceneMemory): string | undefined {
  return sceneMemory.scene.objects.find((sceneObject) => !isContainerObject(sceneObject) && !isConnectorObject(sceneObject))?.id ?? sceneMemory.scene.objects[0]?.id;
}

export function buildSceneQueryExamples(
  sceneMemory: SceneMemory,
  runtimeProfile: ResolvedSceneRuntimeProfile,
  selectedObjectId: string | undefined
): SceneQueryExample[] {
  const anchorObjectId = selectedObjectId ?? getDefaultFocusObjectId(sceneMemory);
  const searchableObject = sceneMemory.scene.objects.find((sceneObject) => !isContainerObject(sceneObject) && !isConnectorObject(sceneObject));
  const searchText = searchableObject?.label ?? searchableObject?.role ?? searchableObject?.id ?? sceneMemory.scene.sceneId;
  const examples: SceneQueryExample[] = [
    {
      label: "文本搜索",
      note: "按名称或角色搜索对象",
      value: searchText
    },
    {
      label: "全局事件",
      note: "查看整张场景的事件时间线",
      value: buildGlobalEventQuery()
    }
  ];

  if (!anchorObjectId) {
    return examples;
  }

  return [
    {
      label: "偏移查询",
      note: "通过空间偏移定位对象",
      value: buildOffsetQuery(anchorObjectId, runtimeProfile.spatial.defaultOffsetDistance)
    },
    {
      label: "引用定位",
      note: "直接查看对象边界和中心",
      value: anchorObjectId
    },
    {
      label: "对象事件",
      note: "查看当前对象发生过什么",
      value: buildObjectEventQuery(anchorObjectId)
    },
    ...examples
  ];
}

export function buildDefaultSceneQueryText(sceneMemory: SceneMemory, runtimeProfile: ResolvedSceneRuntimeProfile): string {
  const focusObjectId = getDefaultFocusObjectId(sceneMemory);
  return focusObjectId ? buildOffsetQuery(focusObjectId, runtimeProfile.spatial.defaultOffsetDistance) : buildGlobalEventQuery();
}
