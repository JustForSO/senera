import { z } from "zod";

import { zodSchemaToJsonSchema } from "../../jsonSchema/index.js";
import { SceneDocumentSchema } from "../../spatialMemory/SceneDocumentCompiler.js";
import {
  BBoxSchema,
  EventRecordSchema,
  PointSchema,
  ViewportSchema
} from "../../spatialMemory/SpatialIr.js";
import { SceneMemorySessionSchema } from "../../spatialMemory/SceneMemoryRepository.js";

const PositiveIntegerSchema = z.number().int().positive();
const NonNegativeIntegerSchema = z.number().int().nonnegative();
const FiniteNumberSchema = z.number().finite();

const EventFlowRecordSchema = z.object({
  time: z.string().min(1).optional(),
  subject: z.string().min(1).optional(),
  subjectRole: z.string().min(1).optional(),
  action: z.string().min(1),
  object: z.string().min(1).optional(),
  objectRole: z.string().min(1).optional(),
  target: z.string().min(1).optional(),
  summary: z.string().min(1).optional(),
  stateKey: z.string().min(1).optional(),
  stateValue: z.string().min(1).optional()
});

const SceneStatsSchema = z.object({
  objectCount: NonNegativeIntegerSchema,
  relationCount: NonNegativeIntegerSchema,
  eventCount: NonNegativeIntegerSchema,
  searchableTokenCount: NonNegativeIntegerSchema,
  spatialCellCount: NonNegativeIntegerSchema,
  linkedObjectCount: NonNegativeIntegerSchema,
  timeStart: z.string().min(1).optional(),
  timeEnd: z.string().min(1).optional()
});

const SceneObjectHitSchema = z.object({
  objectId: z.string().min(1),
  label: z.string().min(1).optional(),
  role: z.string().min(1).optional(),
  geometryKind: z.string().min(1),
  bounds: BBoxSchema,
  center: PointSchema,
  traits: z.array(z.string().min(1)).default([]),
  searchText: z.array(z.string().min(1)).default([]),
  score: FiniteNumberSchema.optional(),
  reason: z.string().min(1).optional()
});

const SceneEventSummarySchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  time: z.string().min(1),
  title: z.string().min(1).optional(),
  targetId: z.string().min(1).optional(),
  targetIds: z.array(z.string().min(1)).default([]),
  summary: z.string().min(1),
  stateChangeCount: NonNegativeIntegerSchema
});

const SceneRelationSummarySchema = z.object({
  id: z.string().min(1).optional(),
  type: z.string().min(1),
  subjectId: z.string().min(1),
  objectId: z.string().min(1),
  value: FiniteNumberSchema.optional()
});

const SceneMutationResultSchema = z.object({
  session: SceneMemorySessionSchema,
  sceneId: z.string().min(1),
  stats: SceneStatsSchema
});

const SceneSelectorDirectionSchema = z.enum(["Right", "Left", "Above", "Below"]);

const SceneSelectReferenceInputSchema = z.object({
  mode: z.literal("reference"),
  sceneId: z.string().min(1).optional(),
  objectId: z.string().min(1),
  rememberFocus: z.boolean().optional()
});

const SceneSelectSearchInputSchema = z.object({
  mode: z.literal("search"),
  sceneId: z.string().min(1).optional(),
  query: z.string().min(1),
  limit: PositiveIntegerSchema.optional(),
  rememberFocus: z.boolean().optional()
});

const SceneSelectOffsetInputSchema = z.object({
  mode: z.literal("offset"),
  sceneId: z.string().min(1).optional(),
  anchorRef: z.string().min(1),
  direction: SceneSelectorDirectionSchema,
  distance: FiniteNumberSchema,
  limit: PositiveIntegerSchema.optional(),
  rememberFocus: z.boolean().optional()
});

const SceneSelectPointInputSchema = z.object({
  mode: z.literal("point"),
  sceneId: z.string().min(1).optional(),
  x: FiniteNumberSchema,
  y: FiniteNumberSchema,
  includeConnectors: z.boolean().optional(),
  includeContainers: z.boolean().optional(),
  limit: PositiveIntegerSchema.optional(),
  rememberFocus: z.boolean().optional()
});

const SceneSelectNeighborsInputSchema = z.object({
  mode: z.literal("neighbors"),
  sceneId: z.string().min(1).optional(),
  objectId: z.string().min(1),
  limit: PositiveIntegerSchema.optional(),
  rememberFocus: z.boolean().optional()
});

export const SceneListScenesInputZodSchema = z.object({
  sessionId: z.string().min(1).optional()
});

export const SceneListScenesOutputZodSchema = z.object({
  session: SceneMemorySessionSchema,
  scenes: z.array(
    z.object({
      sceneId: z.string().min(1),
      isActive: z.boolean(),
      exists: z.boolean(),
      stats: SceneStatsSchema.optional()
    })
  ).default([])
});

export const SceneCreateFromDocumentInputZodSchema = z.object({
  document: SceneDocumentSchema,
  activate: z.boolean().optional(),
  snapshot: z.boolean().optional(),
  focusObjectId: z.string().min(1).optional()
});

export const SceneCreateFromDocumentOutputZodSchema = SceneMutationResultSchema;

export const SceneCreateFromEventFlowInputZodSchema = z.object({
  sceneId: z.string().min(1).optional(),
  viewport: ViewportSchema.optional(),
  records: z.array(EventFlowRecordSchema).min(1),
  activate: z.boolean().optional(),
  snapshot: z.boolean().optional(),
  focusObjectId: z.string().min(1).optional()
});

export const SceneCreateFromEventFlowOutputZodSchema = SceneMutationResultSchema;

export const SceneImportSvgInputZodSchema = z.object({
  sceneId: z.string().min(1).optional(),
  svgText: z.string().min(1),
  activate: z.boolean().optional(),
  snapshot: z.boolean().optional(),
  focusObjectId: z.string().min(1).optional()
});

export const SceneImportSvgOutputZodSchema = SceneMutationResultSchema;

export const SceneAppendEventsInputZodSchema = z.object({
  sceneId: z.string().min(1).optional(),
  events: z.array(EventRecordSchema).min(1),
  activate: z.boolean().optional(),
  snapshot: z.boolean().optional(),
  focusObjectId: z.string().min(1).optional()
});

export const SceneAppendEventsOutputZodSchema = SceneMutationResultSchema.extend({
  appendedCount: NonNegativeIntegerSchema,
  replacedCount: NonNegativeIntegerSchema,
  totalEventCount: NonNegativeIntegerSchema
});

export const SceneSelectObjectsInputZodSchema = z.discriminatedUnion("mode", [
  SceneSelectReferenceInputSchema,
  SceneSelectSearchInputSchema,
  SceneSelectOffsetInputSchema,
  SceneSelectPointInputSchema,
  SceneSelectNeighborsInputSchema
]);

export const SceneSelectObjectsOutputZodSchema = z.object({
  session: SceneMemorySessionSchema,
  sceneId: z.string().min(1),
  mode: z.string().min(1),
  hits: z.array(SceneObjectHitSchema).default([]),
  anchorPoint: PointSchema.optional()
});

export const SceneSelectEventsInputZodSchema = z.object({
  sceneId: z.string().min(1).optional(),
  objectId: z.string().min(1).optional(),
  limit: PositiveIntegerSchema.optional(),
  rememberFocus: z.boolean().optional()
});

export const SceneSelectEventsOutputZodSchema = z.object({
  session: SceneMemorySessionSchema,
  sceneId: z.string().min(1),
  objectId: z.string().min(1).optional(),
  total: NonNegativeIntegerSchema,
  events: z.array(SceneEventSummarySchema).default([])
});

export const SceneDescribeObjectInputZodSchema = z.object({
  sceneId: z.string().min(1).optional(),
  objectId: z.string().min(1),
  eventLimit: PositiveIntegerSchema.optional(),
  rememberFocus: z.boolean().optional()
});

export const SceneDescribeObjectOutputZodSchema = z.object({
  session: SceneMemorySessionSchema,
  sceneId: z.string().min(1),
  object: SceneObjectHitSchema,
  relations: z.array(SceneRelationSummarySchema).default([]),
  events: z.array(SceneEventSummarySchema).default([])
});

export const SceneGetStatsInputZodSchema = z.object({
  sceneId: z.string().min(1).optional()
});

export const SceneGetStatsOutputZodSchema = z.object({
  session: SceneMemorySessionSchema,
  sceneId: z.string().min(1).optional(),
  stats: SceneStatsSchema.optional()
});

export const SceneRenderSvgInputZodSchema = z.object({
  sceneId: z.string().min(1).optional()
});

export const SceneRenderSvgOutputZodSchema = z.object({
  session: SceneMemorySessionSchema,
  sceneId: z.string().min(1),
  svg: z.string().min(1)
});

export const SceneListScenesInputSchema = toJsonSchema(SceneListScenesInputZodSchema);
export const SceneListScenesOutputSchema = toJsonSchema(SceneListScenesOutputZodSchema);
export const SceneCreateFromDocumentInputSchema = toJsonSchema(SceneCreateFromDocumentInputZodSchema);
export const SceneCreateFromDocumentOutputSchema = toJsonSchema(SceneCreateFromDocumentOutputZodSchema);
export const SceneCreateFromEventFlowInputSchema = toJsonSchema(SceneCreateFromEventFlowInputZodSchema);
export const SceneCreateFromEventFlowOutputSchema = toJsonSchema(SceneCreateFromEventFlowOutputZodSchema);
export const SceneImportSvgInputSchema = toJsonSchema(SceneImportSvgInputZodSchema);
export const SceneImportSvgOutputSchema = toJsonSchema(SceneImportSvgOutputZodSchema);
export const SceneAppendEventsInputSchema = toJsonSchema(SceneAppendEventsInputZodSchema);
export const SceneAppendEventsOutputSchema = toJsonSchema(SceneAppendEventsOutputZodSchema);
export const SceneSelectObjectsInputSchema = toJsonSchema(SceneSelectObjectsInputZodSchema);
export const SceneSelectObjectsOutputSchema = toJsonSchema(SceneSelectObjectsOutputZodSchema);
export const SceneSelectEventsInputSchema = toJsonSchema(SceneSelectEventsInputZodSchema);
export const SceneSelectEventsOutputSchema = toJsonSchema(SceneSelectEventsOutputZodSchema);
export const SceneDescribeObjectInputSchema = toJsonSchema(SceneDescribeObjectInputZodSchema);
export const SceneDescribeObjectOutputSchema = toJsonSchema(SceneDescribeObjectOutputZodSchema);
export const SceneGetStatsInputSchema = toJsonSchema(SceneGetStatsInputZodSchema);
export const SceneGetStatsOutputSchema = toJsonSchema(SceneGetStatsOutputZodSchema);
export const SceneRenderSvgInputSchema = toJsonSchema(SceneRenderSvgInputZodSchema);
export const SceneRenderSvgOutputSchema = toJsonSchema(SceneRenderSvgOutputZodSchema);

function toJsonSchema(schema) {
  return zodSchemaToJsonSchema(schema);
}
