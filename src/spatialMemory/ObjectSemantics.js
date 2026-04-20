const DefaultLabelOffset = { x: 0, y: -14 };
const ConnectorTraits = new Set(["connector"]);
const ContainerTraits = new Set(["container"]);

function normalizeSemanticValue(value) {
  return value?.trim().toLowerCase();
}

function hasTrait(sceneObject, traitSet) {
  return sceneObject.behavior?.traits.some((trait) => traitSet.has(trait.trim().toLowerCase())) ?? false;
}

export function isLinearSceneObject(sceneObject) {
  return sceneObject.geometry.kind === "Line" || sceneObject.geometry.kind === "Polyline" || sceneObject.geometry.kind === "Path";
}

export function isConnectorObject(sceneObject) {
  return hasTrait(sceneObject, ConnectorTraits) || normalizeSemanticValue(sceneObject.role) === "connector" || isLinearSceneObject(sceneObject);
}

export function isContainerObject(sceneObject) {
  return hasTrait(sceneObject, ContainerTraits) || normalizeSemanticValue(sceneObject.role) === "container";
}

export function canSelectObject(sceneObject) {
  return sceneObject.behavior?.selectable ?? true;
}

export function canSearchObject(sceneObject) {
  return sceneObject.behavior?.searchable ?? true;
}

export function canUseObjectAsSpatialTarget(sceneObject) {
  if (sceneObject.behavior?.spatialTarget !== undefined) {
    return sceneObject.behavior.spatialTarget;
  }

  return !isConnectorObject(sceneObject);
}

export function canUseObjectAsEventTarget(sceneObject) {
  if (sceneObject.behavior?.eventTarget !== undefined) {
    return sceneObject.behavior.eventTarget;
  }

  return !isConnectorObject(sceneObject);
}

export function collectObjectSearchTexts(sceneObject, options = {}) {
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

  return values.filter(Boolean);
}

export function resolveObjectCornerRadius(sceneObject) {
  if (sceneObject.render?.cornerRadius !== undefined) {
    return sceneObject.render.cornerRadius;
  }

  const legacyCornerRadius = sceneObject.metadata?.cornerRadius;
  return typeof legacyCornerRadius === "number" && Number.isFinite(legacyCornerRadius) && legacyCornerRadius >= 0
    ? legacyCornerRadius
    : undefined;
}

export function resolveObjectLabelText(sceneObject) {
  return sceneObject.render?.label?.text ?? sceneObject.label ?? sceneObject.id;
}

export function resolveObjectLabelOffset(sceneObject) {
  const offset = sceneObject.render?.label?.offset;
  return offset ?? DefaultLabelOffset;
}

export function shouldRenderObjectLabel(sceneObject, emphasized = false) {
  const visibility = sceneObject.render?.label?.visibility ?? "Auto";
  if (visibility === "Hidden") {
    return false;
  }

  if (visibility === "Always") {
    return true;
  }

  return emphasized || (!isConnectorObject(sceneObject) && !isContainerObject(sceneObject));
}

function semanticRenderBias(sceneObject) {
  if (isContainerObject(sceneObject)) {
    return -100;
  }

  if (isConnectorObject(sceneObject)) {
    return 50;
  }

  return 0;
}

export function resolveObjectZIndex(sceneObject) {
  return (sceneObject.render?.zIndex ?? 0) + semanticRenderBias(sceneObject);
}

export function compareSceneObjectsForRender(first, second) {
  const zIndexDelta = resolveObjectZIndex(first) - resolveObjectZIndex(second);
  if (zIndexDelta !== 0) {
    return zIndexDelta;
  }

  return first.id.localeCompare(second.id);
}
