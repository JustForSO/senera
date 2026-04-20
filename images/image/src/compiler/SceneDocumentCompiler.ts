import { z } from "zod";

import {
  GeometrySchema,
  ObjectStyleSchema,
  PointSchema,
  SceneObjectBehaviorSchema,
  SceneObjectRenderSchema,
  SceneRuntimeProfileSchema,
  SourceRefSchema,
  ViewportSchema,
  parseSceneMemory,
  type SceneMemory
} from "@/spatial/SpatialIr";

const JsonValueSchema: z.ZodType<unknown> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(JsonValueSchema),
    z.record(z.string(), JsonValueSchema)
  ])
);

const JsonObjectSchema = z.record(z.string(), JsonValueSchema);

export const SceneDocumentNodeSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1).optional(),
  role: z.string().min(1).optional(),
  geometry: GeometrySchema,
  anchors: z.record(z.string(), PointSchema).optional(),
  style: ObjectStyleSchema.optional(),
  render: SceneObjectRenderSchema.optional(),
  behavior: SceneObjectBehaviorSchema.optional(),
  source: SourceRefSchema.optional(),
  metadata: JsonObjectSchema.optional()
});

export const SceneDocumentLinkVisualSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1).optional(),
  role: z.string().min(1).optional(),
  geometry: GeometrySchema,
  anchors: z.record(z.string(), PointSchema).optional(),
  style: ObjectStyleSchema.optional(),
  render: SceneObjectRenderSchema.optional(),
  behavior: SceneObjectBehaviorSchema.optional(),
  source: SourceRefSchema.optional(),
  metadata: JsonObjectSchema.optional()
});

export const SceneDocumentLinkSchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1).default("link"),
  sourceId: z.string().min(1),
  targetId: z.string().min(1),
  value: z.number().finite().optional(),
  metadata: JsonObjectSchema.optional(),
  visual: SceneDocumentLinkVisualSchema.optional()
});

export const SceneDocumentChangeSchema = z.object({
  objectId: z.string().min(1),
  property: z.string().min(1),
  nextValue: JsonValueSchema.optional()
});

export const SceneDocumentEventSchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1).default("Event"),
  time: z.union([z.string().min(1), z.number().finite()]).optional(),
  title: z.string().min(1).optional(),
  summary: z.string().min(1).optional(),
  targetId: z.string().min(1).optional(),
  targetIds: z.array(z.string().min(1)).default([]),
  stateChanges: z.array(SceneDocumentChangeSchema).default([]),
  metadata: JsonObjectSchema.optional()
});

export const SceneDocumentSchema = z.object({
  documentId: z.string().min(1),
  viewport: ViewportSchema,
  nodes: z.array(SceneDocumentNodeSchema).default([]),
  links: z.array(SceneDocumentLinkSchema).default([]),
  events: z.array(SceneDocumentEventSchema).default([]),
  metadata: JsonObjectSchema.optional(),
  runtime: SceneRuntimeProfileSchema.optional()
});

export type SceneDocument = z.infer<typeof SceneDocumentSchema>;
export type SceneDocumentNode = z.infer<typeof SceneDocumentNodeSchema>;
export type SceneDocumentLink = z.infer<typeof SceneDocumentLinkSchema>;
export type SceneDocumentEvent = z.infer<typeof SceneDocumentEventSchema>;

function normalizeEventTargets(eventRecord: SceneDocumentEvent): string[] {
  const targetIds = [...eventRecord.targetIds];
  if (eventRecord.targetId && !targetIds.includes(eventRecord.targetId)) {
    targetIds.unshift(eventRecord.targetId);
  }
  return targetIds;
}

function mapDocumentObject(node: SceneDocumentNode | NonNullable<SceneDocumentLink["visual"]>) {
  return {
    id: node.id,
    ...(node.label ? { label: node.label } : {}),
    ...(node.role ? { role: node.role } : {}),
    geometry: node.geometry,
    ...(node.anchors ? { anchors: node.anchors } : {}),
    ...(node.style ? { style: node.style } : {}),
    ...(node.render ? { render: node.render } : {}),
    ...(node.behavior ? { behavior: node.behavior } : {}),
    ...(node.metadata ? { metadata: node.metadata } : {}),
    ...(node.source ? { source: node.source } : {})
  };
}

export function parseSceneDocument(input: unknown): SceneDocument {
  return SceneDocumentSchema.parse(input);
}

export function compileSceneMemoryFromDocument(input: unknown): SceneMemory {
  const document = parseSceneDocument(input);

  return parseSceneMemory({
    scene: {
      sceneId: document.documentId,
      viewport: document.viewport,
      objects: [
        ...document.nodes.map((node) => mapDocumentObject(node)),
        ...document.links.flatMap((link) => (link.visual ? [mapDocumentObject(link.visual)] : []))
      ],
      ...(document.metadata ? { metadata: document.metadata } : {}),
      ...(document.runtime ? { runtime: document.runtime } : {}),
      relations: document.links.map((link) => ({
        id: link.id,
        type: link.type,
        subjectId: link.sourceId,
        objectId: link.targetId,
        ...(link.value !== undefined ? { value: link.value } : {}),
        ...(link.metadata ? { metadata: link.metadata } : {})
      }))
    },
    events: document.events.map((eventRecord, index) => {
      const targetIds = normalizeEventTargets(eventRecord);
      return {
        id: eventRecord.id,
        type: eventRecord.type,
        time: eventRecord.time !== undefined ? String(eventRecord.time) : `T+${index}`,
        ...(eventRecord.title ? { title: eventRecord.title } : {}),
        ...(targetIds[0] ? { targetId: targetIds[0] } : {}),
        targetIds,
        summary: eventRecord.summary ?? eventRecord.title ?? eventRecord.id,
        stateChanges: eventRecord.stateChanges.map((change) => ({
          objectId: change.objectId,
          property: change.property,
          nextValue: change.nextValue ?? null
        })),
        ...(eventRecord.metadata ? { metadata: eventRecord.metadata } : {})
      };
    })
  });
}
