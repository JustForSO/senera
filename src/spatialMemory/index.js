export {
  BBoxSchema,
  EventRecordSchema,
  GeometrySchema,
  ObjectStyleSchema,
  PointSchema,
  SceneIrSchema,
  SceneMemorySchema,
  SceneObjectSchema,
  SceneRelationSchema,
  SceneRuntimeProfileSchema,
  ViewportSchema,
  parseSceneIr,
  parseSceneMemory
} from "./SpatialIr.js";
export { applyMatrixToPoint, IdentityMatrix, parseTransformList } from "./SvgTransform.js";
export { buildReferenceId, ensureUniqueReferenceId, toPascalToken } from "./ObjectReference.js";
export {
  bboxFromGeometry,
  bboxFromPoints,
  centerFromGeometry,
  distanceBetweenObjects,
  distanceBetweenPoints,
  pointAtOffset,
  pointInGeometry
} from "./GeometryMath.js";
export {
  canSearchObject,
  canSelectObject,
  canUseObjectAsEventTarget,
  canUseObjectAsSpatialTarget,
  collectObjectSearchTexts,
  compareSceneObjectsForRender,
  isConnectorObject,
  isContainerObject,
  isLinearSceneObject,
  resolveObjectCornerRadius,
  resolveObjectLabelOffset,
  resolveObjectLabelText,
  resolveObjectZIndex,
  shouldRenderObjectLabel
} from "./ObjectSemantics.js";
export {
  DefaultResolvedSceneRuntimeProfile,
  resolveSceneRuntimeProfile
} from "./SceneRuntimeProfile.js";
export { normalizeSceneSearchText, tokenizeSceneSearchText } from "./SceneSearchText.js";
export {
  findTokenSequence,
  firstTokenOfKind,
  sliceFromTokenRange,
  tokenizeText,
  tokenSequenceEquals
} from "./TextTokens.js";
export { parseSceneDocument, compileSceneMemoryFromDocument } from "./SceneDocumentCompiler.js";
export { TextActionRules } from "./TextSceneLexicon.js";
export { compileSceneMemoryFromText, parseEventFlowTextToRecords } from "./TextSceneCompiler.js";
export { importSceneFromSvg } from "./SvgImporter.js";
export { getDefaultFocusObjectId } from "./SceneFocus.js";
export {
  SceneMemoryRepository,
  SceneMemorySessionSchema,
  SceneMemorySnapshotSchema
} from "./SceneMemoryRepository.js";
export { SceneMemoryService, buildSceneContextXml } from "./SceneMemoryService.js";
export { SceneRuntimeIndex } from "./SceneRuntimeIndex.js";
export { isSceneMemoryInput, resolveSceneRuntimeIndex } from "./SceneRuntimeInput.js";
export { exportSceneToSvgString } from "./SvgExporter.js";
export { compileSceneMemoryFromEventFlow } from "./eventFlow/EventFlowCompiler.js";
export {
  classifyObjectKind,
  entityKey,
  getRoleProfile,
  inferStateKey,
  looksLikeEntityLabel,
  normalizeActionType,
  normalizeEntityLabel,
  normalizeWhitespace,
  resolveRole
} from "./eventFlow/EventFlowSemantics.js";
export { buildSummary, computeViewportFromObjects, synthesizeObjects } from "./eventFlow/EventFlowLayout.js";
