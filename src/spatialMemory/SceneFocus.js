import { isConnectorObject, isContainerObject } from "./ObjectSemantics.js";

export function getDefaultFocusObjectId(sceneMemory) {
  return (
    sceneMemory.scene.objects.find(
      (sceneObject) => !isContainerObject(sceneObject) && !isConnectorObject(sceneObject)
    )?.id ?? sceneMemory.scene.objects[0]?.id
  );
}
