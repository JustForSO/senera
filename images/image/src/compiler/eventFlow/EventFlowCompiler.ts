import { parseSceneMemory, type EventRecord, type SceneMemory } from "@/spatial/SpatialIr";
import { toPascalToken } from "@/spatial/ObjectReference";

import { buildSummary, computeViewportFromObjects, synthesizeObjects } from "./EventFlowLayout";
import {
  classifyObjectKind,
  entityKey,
  inferStateKey,
  normalizeActionType,
  normalizeEntityLabel,
  normalizeWhitespace
} from "./EventFlowSemantics";
import type { EntityAccumulator, EventFlowCompileInput, EventFlowRecord } from "./EventFlowTypes";

export type { EventFlowCompileInput, EventFlowRecord } from "./EventFlowTypes";

function normalizeRecords(records: EventFlowRecord[]): EventFlowRecord[] {
  return records.map((record) => ({
    ...record,
    ...(record.subject ? { subject: normalizeEntityLabel(record.subject) } : {}),
    ...(record.object ? { object: normalizeEntityLabel(record.object) } : {}),
    ...(record.target ? { target: normalizeEntityLabel(record.target) } : {}),
    action: normalizeWhitespace(record.action),
    ...(record.summary ? { summary: normalizeWhitespace(record.summary) } : {}),
    ...(record.stateKey ? { stateKey: normalizeWhitespace(record.stateKey) } : {}),
    ...(record.stateValue ? { stateValue: normalizeWhitespace(record.stateValue) } : {})
  }));
}

function registerEntity(
  entities: Map<string, EntityAccumulator>,
  label: string | undefined,
  explicitRole: string | undefined,
  mentionIndex: number
): void {
  const normalizedLabel = normalizeEntityLabel(label);
  if (!normalizedLabel) {
    return;
  }

  const key = entityKey(normalizedLabel);
  const existing = entities.get(key);
  if (existing) {
    existing.mentionCount += 1;
    existing.firstMentionIndex = Math.min(existing.firstMentionIndex, mentionIndex);
    if (explicitRole) {
      existing.explicitRoles.add(explicitRole);
    }
    return;
  }

  const accumulator: EntityAccumulator = {
    key,
    label: normalizedLabel,
    firstMentionIndex: mentionIndex,
    mentionCount: 1,
    explicitRoles: new Set<string>(),
    incoming: new Set<string>(),
    outgoing: new Set<string>()
  };

  if (explicitRole) {
    accumulator.explicitRoles.add(explicitRole);
  }

  entities.set(key, accumulator);
}

function buildEntityGraph(normalizedRecords: EventFlowRecord[]) {
  const entities = new Map<string, EntityAccumulator>();
  const relationKeys: Array<{ subjectKey: string; objectKey: string }> = [];

  normalizedRecords.forEach((record, index) => {
    const objectKind = classifyObjectKind(record);
    registerEntity(entities, record.subject, record.subjectRole, index);
    registerEntity(entities, record.target, undefined, index);

    if (objectKind === "entity") {
      registerEntity(entities, record.object, record.objectRole, index);
    }

    const subjectLabel = normalizeEntityLabel(record.subject);
    const objectLabel = objectKind === "entity" ? normalizeEntityLabel(record.object) : undefined;
    const targetLabel = normalizeEntityLabel(record.target);
    const relationObjectLabel = objectLabel ?? (targetLabel && targetLabel !== subjectLabel ? targetLabel : undefined);

    if (!subjectLabel || !relationObjectLabel) {
      return;
    }

    const subjectKey = entityKey(subjectLabel);
    const objectKey = entityKey(relationObjectLabel);
    relationKeys.push({ subjectKey, objectKey });
    entities.get(subjectKey)?.outgoing.add(objectKey);
    entities.get(objectKey)?.incoming.add(subjectKey);
  });

  return { entities: [...entities.values()], relationKeys };
}

function buildRelations(normalizedRecords: EventFlowRecord[], idByEntityKey: Map<string, string>) {
  return normalizedRecords
    .map((record, index) => {
      const objectKind = classifyObjectKind(record);
      const subjectLabel = normalizeEntityLabel(record.subject);
      const objectLabel = objectKind === "entity" ? normalizeEntityLabel(record.object) : undefined;
      const targetLabel = normalizeEntityLabel(record.target);
      const relationObjectLabel = objectLabel ?? (targetLabel && targetLabel !== subjectLabel ? targetLabel : undefined);

      if (!subjectLabel || !relationObjectLabel) {
        return undefined;
      }

      const subjectId = idByEntityKey.get(entityKey(subjectLabel));
      const objectId = idByEntityKey.get(entityKey(relationObjectLabel));
      if (!subjectId || !objectId) {
        return undefined;
      }

      return {
        id: `Relation#${toPascalToken(subjectLabel)}${toPascalToken(normalizeActionType(record.action))}${toPascalToken(relationObjectLabel)}${index + 1}`,
        type: normalizeActionType(record.action),
        subjectId,
        objectId,
        metadata: {
          compiler: "EventFlowCompiler",
          sourceAction: record.action
        }
      };
    })
    .filter((relation): relation is NonNullable<typeof relation> => Boolean(relation));
}

function buildEvents(normalizedRecords: EventFlowRecord[], idByEntityKey: Map<string, string>): EventRecord[] {
  return normalizedRecords.map((record, index) => {
    const objectKind = classifyObjectKind(record);
    const subjectLabel = normalizeEntityLabel(record.subject);
    const objectLabel = objectKind === "entity" ? normalizeEntityLabel(record.object) : undefined;
    const targetLabel = normalizeEntityLabel(record.target) ?? objectLabel ?? subjectLabel;
    const targetId = targetLabel ? idByEntityKey.get(entityKey(targetLabel)) : undefined;
    const fallbackTargetId = subjectLabel ? idByEntityKey.get(entityKey(subjectLabel)) : undefined;
    const stateValue = record.stateValue ?? (objectKind === "state" ? normalizeEntityLabel(record.object) : undefined);
    const derivedTargetId = targetId ?? fallbackTargetId;
    const stateChanges = derivedTargetId && stateValue
      ? [
          {
            objectId: derivedTargetId,
            property: record.stateKey ?? inferStateKey(record.action, stateValue),
            nextValue: stateValue
          }
        ]
      : [];

        return {
      id: `Event#${normalizeActionType(record.action)}${index + 1}`,
      type: normalizeActionType(record.action),
      time: record.time ?? `T+${index}`,
      ...(derivedTargetId ? { targetId: derivedTargetId } : {}),
      targetIds: derivedTargetId ? [derivedTargetId] : [],
      summary: buildSummary(record, objectKind),
      stateChanges
    };
  });
}

export function compileSceneMemoryFromEventFlow(input: EventFlowCompileInput): SceneMemory {
  const normalizedRecords = normalizeRecords(input.records);
  const { entities, relationKeys } = buildEntityGraph(normalizedRecords);
  const objects = synthesizeObjects(entities, relationKeys);
  const idByEntityKey = new Map(objects.map((sceneObject) => [entityKey(sceneObject.label ?? sceneObject.id), sceneObject.id]));
  const relations = buildRelations(normalizedRecords, idByEntityKey);
  const events = buildEvents(normalizedRecords, idByEntityKey);
  const computedViewport = computeViewportFromObjects(objects);
  const viewport = {
    width: input.viewport?.width ?? computedViewport.width,
    height: input.viewport?.height ?? computedViewport.height
  };

  return parseSceneMemory({
    scene: {
      sceneId: input.sceneId ?? "CompiledEventFlowScene",
      viewport: {
        width: viewport.width,
        height: viewport.height,
        viewBox: {
          x: 0,
          y: 0,
          width: viewport.width,
          height: viewport.height
        }
      },
      objects,
      relations
    },
    events
  });
}



