import { z } from "zod";

const FiniteNumberSchema = z.number().finite();
const PositiveIntegerSchema = z.number().int().positive();
const NonNegativeIntegerSchema = z.number().int().nonnegative();

export const PointSchema = z.object({
  x: FiniteNumberSchema,
  y: FiniteNumberSchema
});

export const BBoxSchema = z.object({
  x: FiniteNumberSchema,
  y: FiniteNumberSchema,
  width: FiniteNumberSchema.nonnegative(),
  height: FiniteNumberSchema.nonnegative()
});

export const ViewportSchema = z.object({
  width: FiniteNumberSchema.positive(),
  height: FiniteNumberSchema.positive(),
  viewBox: BBoxSchema.optional()
});

export const StrokeLineCapSchema = z.enum(["butt", "round", "square"]);
export const StrokeLineJoinSchema = z.enum(["miter", "round", "bevel"]);
export const ObjectLabelVisibilitySchema = z.enum(["Auto", "Always", "Hidden"]);

export const ObjectStyleSchema = z.object({
  fill: z.string().min(1).optional(),
  stroke: z.string().min(1).optional(),
  strokeWidth: FiniteNumberSchema.nonnegative().optional(),
  strokeDasharray: z.string().min(1).optional(),
  strokeLinecap: StrokeLineCapSchema.optional(),
  strokeLinejoin: StrokeLineJoinSchema.optional(),
  opacity: FiniteNumberSchema.min(0).max(1).optional()
});

export const ObjectLabelSchema = z.object({
  text: z.string().min(1).optional(),
  visibility: ObjectLabelVisibilitySchema.optional(),
  offset: PointSchema.optional()
});

export const SceneObjectRenderSchema = z.object({
  cornerRadius: FiniteNumberSchema.nonnegative().optional(),
  zIndex: FiniteNumberSchema.optional(),
  label: ObjectLabelSchema.optional()
});

export const SceneObjectBehaviorSchema = z.object({
  traits: z.array(z.string().min(1)).default([]),
  searchableText: z.array(z.string().min(1)).default([]),
  selectable: z.boolean().optional(),
  searchable: z.boolean().optional(),
  spatialTarget: z.boolean().optional(),
  eventTarget: z.boolean().optional()
});

export const SceneRuntimeProfileSchema = z.object({
  search: z
    .object({
      defaultLimit: PositiveIntegerSchema.optional(),
      exactFieldBoost: FiniteNumberSchema.nonnegative().optional(),
      containmentBoost: FiniteNumberSchema.nonnegative().optional(),
      specificityWeight: FiniteNumberSchema.nonnegative().optional()
    })
    .optional(),
  spatial: z
    .object({
      cellDensityFactor: FiniteNumberSchema.positive().optional(),
      minCellSize: FiniteNumberSchema.positive().optional(),
      maxCellSize: FiniteNumberSchema.positive().optional(),
      neighborhoodRadius: NonNegativeIntegerSchema.optional(),
      offsetDirectHitLimit: PositiveIntegerSchema.optional(),
      offsetNearestLimit: PositiveIntegerSchema.optional(),
      defaultOffsetDistance: FiniteNumberSchema.positive().optional()
    })
    .optional(),
  events: z
    .object({
      objectLimit: PositiveIntegerSchema.optional(),
      sceneLimit: PositiveIntegerSchema.optional()
    })
    .optional()
});

export const SourceRefSchema = z.object({
  kind: z.string().min(1),
  sourceId: z.string().min(1).optional()
});

export const RectGeometrySchema = z.object({
  kind: z.literal("Rect"),
  x: FiniteNumberSchema,
  y: FiniteNumberSchema,
  width: FiniteNumberSchema.nonnegative(),
  height: FiniteNumberSchema.nonnegative()
});

export const CircleGeometrySchema = z.object({
  kind: z.literal("Circle"),
  cx: FiniteNumberSchema,
  cy: FiniteNumberSchema,
  r: FiniteNumberSchema.nonnegative()
});

export const EllipseGeometrySchema = z.object({
  kind: z.literal("Ellipse"),
  cx: FiniteNumberSchema,
  cy: FiniteNumberSchema,
  rx: FiniteNumberSchema.nonnegative(),
  ry: FiniteNumberSchema.nonnegative()
});

export const LineGeometrySchema = z.object({
  kind: z.literal("Line"),
  x1: FiniteNumberSchema,
  y1: FiniteNumberSchema,
  x2: FiniteNumberSchema,
  y2: FiniteNumberSchema
});

export const PolygonGeometrySchema = z.object({
  kind: z.literal("Polygon"),
  points: z.array(PointSchema).min(3)
});

export const PolylineGeometrySchema = z.object({
  kind: z.literal("Polyline"),
  points: z.array(PointSchema).min(2)
});

export const PathGeometrySchema = z.object({
  kind: z.literal("Path"),
  d: z.string().min(1),
  points: z.array(PointSchema).min(1)
});

export const GeometrySchema = z.discriminatedUnion("kind", [
  RectGeometrySchema,
  CircleGeometrySchema,
  EllipseGeometrySchema,
  LineGeometrySchema,
  PolygonGeometrySchema,
  PolylineGeometrySchema,
  PathGeometrySchema
]);

export const SceneObjectSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1).optional(),
  role: z.string().min(1).optional(),
  geometry: GeometrySchema,
  anchors: z.record(z.string(), PointSchema).optional(),
  style: ObjectStyleSchema.optional(),
  render: SceneObjectRenderSchema.optional(),
  behavior: SceneObjectBehaviorSchema.optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
  source: SourceRefSchema.optional()
});

export const EventRecordSchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  time: z.string().min(1),
  title: z.string().min(1).optional(),
  targetId: z.string().min(1).optional(),
  targetIds: z.array(z.string().min(1)).default([]),
  summary: z.string().min(1),
  stateChanges: z
    .array(
      z.object({
        objectId: z.string().min(1),
        property: z.string().min(1),
        nextValue: z.unknown()
      })
    )
    .default([]),
  metadata: z.record(z.string(), z.unknown()).optional()
});

export const SceneIrSchema = z.object({
  sceneId: z.string().min(1),
  viewport: ViewportSchema,
  objects: z.array(SceneObjectSchema),
  metadata: z.record(z.string(), z.unknown()).optional(),
  runtime: SceneRuntimeProfileSchema.optional(),
  relations: z
    .array(
      z.object({
        id: z.string().min(1).optional(),
        type: z.string().min(1),
        subjectId: z.string().min(1),
        objectId: z.string().min(1),
        value: FiniteNumberSchema.optional(),
        metadata: z.record(z.string(), z.unknown()).optional()
      })
    )
    .default([])
});

export const SceneMemorySchema = z.object({
  scene: SceneIrSchema,
  events: z.array(EventRecordSchema)
});

export type Point = z.infer<typeof PointSchema>;
export type BBox = z.infer<typeof BBoxSchema>;
export type Viewport = z.infer<typeof ViewportSchema>;
export type ObjectStyle = z.infer<typeof ObjectStyleSchema>;
export type ObjectLabel = z.infer<typeof ObjectLabelSchema>;
export type SceneObjectRender = z.infer<typeof SceneObjectRenderSchema>;
export type SceneObjectBehavior = z.infer<typeof SceneObjectBehaviorSchema>;
export type SceneRuntimeProfile = z.infer<typeof SceneRuntimeProfileSchema>;
export type Geometry = z.infer<typeof GeometrySchema>;
export type SceneObject = z.infer<typeof SceneObjectSchema>;
export type EventRecord = z.infer<typeof EventRecordSchema>;
export type SceneIr = z.infer<typeof SceneIrSchema>;
export type SceneMemory = z.infer<typeof SceneMemorySchema>;

export function parseSceneIr(input: unknown): SceneIr {
  return SceneIrSchema.parse(input);
}

export function parseSceneMemory(input: unknown): SceneMemory {
  return SceneMemorySchema.parse(input);
}
