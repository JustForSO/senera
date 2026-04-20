import type { Point, SceneObject } from "@/spatial/SpatialIr";

const DefaultLabelOffset: Point = { x: 0, y: -14 };
const ConnectorTraits = new Set(["connector"]);
const ContainerTraits = new Set(["container"]);

function normalizeSemanticValue(value: string | undefined): string | undefined {
  return value?.trim().toLowerCase();
}

function hasTrait(sceneObject: SceneObject, traitSet: Set<string>): boolean {
  return sceneObject.behavior?.traits.some((trait) => traitSet.has(trait.trim().toLowerCase())) ?? false;
}

export function isLinearSceneObject(sceneObject: SceneObject): boolean {
  return sceneObject.geometry.kind === "Line" || sceneObject.geometry.kind === "Polyline" || sceneObject.geometry.kind === "Path";
}

export function isConnectorObject(sceneObject: SceneObject): boolean {
  return hasTrait(sceneObject, ConnectorTraits) || normalizeSemanticValue(sceneObject.role) === "connector" || isLinearSceneObject(sceneObject);
}

export function isContainerObject(sceneObject: SceneObject): boolean {
  return hasTrait(sceneObject, ContainerTraits) || normalizeSemanticValue(sceneObject.role) === "container";
}

export function canSelectObject(sceneObject: SceneObject): boolean {
  return sceneObject.behavior?.selectable ?? true;
}

export function canSearchObject(sceneObject: SceneObject): boolean {
  return sceneObject.behavior?.searchable ?? true;
}

export function canUseObjectAsSpatialTarget(sceneObject: SceneObject): boolean {
  if (sceneObject.behavior?.spatialTarget !== undefined) {
    return sceneObject.behavior.spatialTarget;
  }

  return !isConnectorObject(sceneObject);
}

export function canUseObjectAsEventTarget(sceneObject: SceneObject): boolean {
  if (sceneObject.behavior?.eventTarget !== undefined) {
    return sceneObject.behavior.eventTarget;
  }

  return !isConnectorObject(sceneObject);
}

export function collectObjectSearchTexts(sceneObject: SceneObject, options: { includeGeometryKind?: boolean } = {}): string[] {
  const values = [
    sceneObject.id,
    sceneObject.label,
    sceneObject.role,
    sceneObject.source?.sourceId,
    ...(sceneObject.behavior?.searchableText ?? [])
  ];

  if (options.includeGeometryKind) {
    values.push(sceneObject.geometry.kind);
  }

  return values.filter((value): value is string => Boolean(value));
}

export function resolveObjectCornerRadius(sceneObject: SceneObject): number | undefined {
  if (sceneObject.render?.cornerRadius !== undefined) {
    return sceneObject.render.cornerRadius;
  }

  const legacyCornerRadius = sceneObject.metadata?.cornerRadius;
  return typeof legacyCornerRadius === "number" && Number.isFinite(legacyCornerRadius) && legacyCornerRadius >= 0 ? legacyCornerRadius : undefined;
}

export function resolveObjectLabelText(sceneObject: SceneObject): string {
  return sceneObject.render?.label?.text ?? sceneObject.label ?? sceneObject.id;
}

export function resolveObjectLabelOffset(sceneObject: SceneObject): Point {
  const offset = sceneObject.render?.label?.offset;
  return offset ?? DefaultLabelOffset;
}

export function shouldRenderObjectLabel(sceneObject: SceneObject, emphasized = false): boolean {
  const visibility = sceneObject.render?.label?.visibility ?? "Auto";
  if (visibility === "Hidden") {
    return false;
  }

  if (visibility === "Always") {
    return true;
  }

  return emphasized || (!isConnectorObject(sceneObject) && !isContainerObject(sceneObject));
}

function semanticRenderBias(sceneObject: SceneObject): number {
  if (isContainerObject(sceneObject)) {
    return -100;
  }

  if (isConnectorObject(sceneObject)) {
    return 50;
  }

  return 0;
}

export function resolveObjectZIndex(sceneObject: SceneObject): number {
  return (sceneObject.render?.zIndex ?? 0) + semanticRenderBias(sceneObject);
}

export function compareSceneObjectsForRender(first: SceneObject, second: SceneObject): number {
  const zIndexDelta = resolveObjectZIndex(first) - resolveObjectZIndex(second);
  if (zIndexDelta !== 0) {
    return zIndexDelta;
  }

  return first.id.localeCompare(second.id);
}
