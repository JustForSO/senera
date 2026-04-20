import { create } from "xmlbuilder2";

import { DEFAULT_TIME_ZONE, formatZonedTimestamp } from "../shared/DateTime.js";
import { bboxFromGeometry, centerFromGeometry } from "./GeometryMath.js";
import {
  collectObjectSearchTexts,
  isConnectorObject,
  isContainerObject
} from "./ObjectSemantics.js";
import { compileSceneMemoryFromDocument } from "./SceneDocumentCompiler.js";
import { getDefaultFocusObjectId } from "./SceneFocus.js";
import { SceneRuntimeIndex } from "./SceneRuntimeIndex.js";
import { EventRecordSchema, parseSceneMemory } from "./SpatialIr.js";
import { SceneMemoryRepository, SceneMemorySessionSchema } from "./SceneMemoryRepository.js";
import { exportSceneToSvgString } from "./SvgExporter.js";
import { importSceneFromSvg } from "./SvgImporter.js";
import { compileSceneMemoryFromEventFlow } from "./eventFlow/EventFlowCompiler.js";

const DEFAULT_EVENT_LIMIT = 10;
const DEFAULT_OBJECT_LIMIT = 6;
const DEFAULT_SALIENT_OBJECT_LIMIT = 6;
const DEFAULT_RECENT_EVENT_LIMIT = 3;

export class SceneMemoryService {
  constructor(options) {
    this.repository = options.repository;
    this.defaultSessionId = options.defaultSessionId ?? "default";
    this.snapshotOnWrite = options.snapshotOnWrite ?? true;
    this.timeZone = options.timeZone ?? DEFAULT_TIME_ZONE;
  }

  static create(options) {
    const repository = options.repository ?? new SceneMemoryRepository({
      projectRoot: options.projectRoot,
      memoryDir: options.memoryDir,
      timeZone: options.timeZone
    });

    return new SceneMemoryService({
      repository,
      defaultSessionId: options.defaultSessionId,
      snapshotOnWrite: options.snapshotOnWrite,
      timeZone: options.timeZone
    });
  }

  async listScenes(options = {}) {
    const sessionId = options.sessionId ?? this.defaultSessionId;
    const session = await this.getSession(sessionId);
    const knownSceneIds = await this.getKnownSceneIds(session);
    const scenes = [];

    for (const sceneId of knownSceneIds) {
      const memory = await this.repository.readScene(sceneId);
      const stats = memory ? buildSceneStats(memory) : null;
      scenes.push({
        sceneId,
        isActive: session.activeSceneId === sceneId,
        exists: Boolean(memory),
        ...(stats ? { stats } : {})
      });
    }

    return {
      session: withKnownSceneIds(session, knownSceneIds),
      scenes
    };
  }

  async createSceneFromDocument(input, options = {}) {
    const memory = compileSceneMemoryFromDocument(input.document);
    return this.storeSceneMemory(memory, {
      ...options,
      focusObjectId: input.focusObjectId,
      activate: input.activate,
      snapshot: input.snapshot,
      reason: "scene.create_from_document"
    });
  }

  async createSceneFromEventFlow(input, options = {}) {
    const memory = compileSceneMemoryFromEventFlow({
      sceneId: input.sceneId,
      viewport: input.viewport,
      records: input.records
    });
    return this.storeSceneMemory(memory, {
      ...options,
      focusObjectId: input.focusObjectId,
      activate: input.activate,
      snapshot: input.snapshot,
      reason: "scene.create_from_event_flow"
    });
  }

  async importSceneFromSvgText(input, options = {}) {
    const scene = importSceneFromSvg(input.svgText, {
      sceneId: input.sceneId
    });
    const memory = parseSceneMemory({
      scene,
      events: []
    });

    return this.storeSceneMemory(memory, {
      ...options,
      focusObjectId: input.focusObjectId,
      activate: input.activate,
      snapshot: input.snapshot,
      reason: "scene.import_svg"
    });
  }

  async appendEvents(input, options = {}) {
    const resolved = await this.requireScene(input.sceneId, options.sessionId);
    const existingObjectIds = new Set(resolved.memory.scene.objects.map((sceneObject) => sceneObject.id));
    const parsedEvents = input.events.map((eventRecord) => EventRecordSchema.parse(eventRecord));

    for (const eventRecord of parsedEvents) {
      assertKnownEventTargets(eventRecord, existingObjectIds, resolved.sceneId);
    }

    const existingEventsById = new Map(resolved.memory.events.map((eventRecord) => [eventRecord.id, eventRecord]));
    let replacedCount = 0;
    let appendedCount = 0;

    for (const eventRecord of parsedEvents) {
      if (existingEventsById.has(eventRecord.id)) {
        replacedCount += 1;
      } else {
        appendedCount += 1;
      }
      existingEventsById.set(eventRecord.id, eventRecord);
    }

    const nextMemory = parseSceneMemory({
      scene: resolved.memory.scene,
      events: [...existingEventsById.values()]
    });
    const stored = await this.storeSceneMemory(nextMemory, {
      sessionId: resolved.session.sessionId,
      activate: input.activate ?? true,
      snapshot: input.snapshot,
      focusObjectId: input.focusObjectId ?? resolved.session.focusObjectId,
      reason: "scene.append_events"
    });

    return {
      session: stored.session,
      sceneId: stored.sceneId,
      appendedCount,
      replacedCount,
      totalEventCount: nextMemory.events.length,
      stats: stored.stats
    };
  }

  async selectObjects(input, options = {}) {
    const resolved = await this.requireScene(input.sceneId, options.sessionId);
    const runtimeIndex = new SceneRuntimeIndex(resolved.memory);
    let hits = [];
    let anchorPoint;

    switch (input.mode) {
      case "reference": {
        const sceneObject = runtimeIndex.getObject(input.objectId);
        hits = sceneObject ? [buildObjectHit(sceneObject, { score: 1, reason: "Direct reference lookup" })] : [];
        break;
      }
      case "search":
        hits = runtimeIndex
          .searchObjects(input.query, input.limit ?? DEFAULT_OBJECT_LIMIT)
          .map((hit) => buildObjectHit(runtimeIndex.getObject(hit.objectId), {
            score: hit.score,
            reason: `Matched semantic tokens: ${hit.matchedTokens.join(", ")}`
          }))
          .filter(Boolean);
        break;
      case "offset": {
        const lookup = runtimeIndex.findObjectsAtOffset(
          input.anchorRef,
          input.direction,
          input.distance
        );
        anchorPoint = lookup?.anchorPoint;
        hits = (lookup?.hits ?? [])
          .slice(0, input.limit ?? DEFAULT_OBJECT_LIMIT)
          .map((sceneObject) => buildObjectHit(sceneObject, { reason: "Resolved from runtime spatial index" }));
        break;
      }
      case "point":
        hits = runtimeIndex
          .findObjectsContainingPoint(
            { x: input.x, y: input.y },
            {
              includeConnectors: input.includeConnectors,
              includeContainers: input.includeContainers,
              limit: input.limit ?? DEFAULT_OBJECT_LIMIT
            }
          )
          .map((sceneObject) => buildObjectHit(sceneObject, { reason: "Point containment lookup" }));
        break;
      case "neighbors":
        hits = runtimeIndex
          .getNeighborIds(input.objectId)
          .map((objectId) => runtimeIndex.getObject(objectId))
          .filter(Boolean)
          .slice(0, input.limit ?? DEFAULT_OBJECT_LIMIT)
          .map((sceneObject) => buildObjectHit(sceneObject, { reason: `Neighbor of ${input.objectId}` }));
        break;
      default:
        throw new Error(`Unsupported scene selection mode "${input.mode}".`);
    }

    const session = await this.updateFocusFromHits(
      resolved.session,
      hits,
      input.rememberFocus ?? true
    );

    return {
      session,
      sceneId: resolved.sceneId,
      mode: input.mode,
      hits,
      ...(anchorPoint ? { anchorPoint } : {})
    };
  }

  async selectEvents(input, options = {}) {
    const resolved = await this.requireScene(input.sceneId, options.sessionId);
    const runtimeIndex = new SceneRuntimeIndex(resolved.memory);
    if (input.objectId && !runtimeIndex.getObject(input.objectId)) {
      throw new Error(`Object "${input.objectId}" was not found in scene "${resolved.sceneId}".`);
    }
    const limit = input.limit ?? DEFAULT_EVENT_LIMIT;
    const events = input.objectId
      ? runtimeIndex.getEventsForObject(input.objectId).slice(0, limit)
      : resolved.memory.events.slice(0, limit);
    const session = input.objectId && input.rememberFocus !== false
      ? await this.updateSessionFocus(resolved.session, input.objectId)
      : resolved.session;

    return {
      session,
      sceneId: resolved.sceneId,
      ...(input.objectId ? { objectId: input.objectId } : {}),
      total: events.length,
      events: events.map(buildEventSummary)
    };
  }

  async describeObject(input, options = {}) {
    const resolved = await this.requireScene(input.sceneId, options.sessionId);
    const runtimeIndex = new SceneRuntimeIndex(resolved.memory);
    const sceneObject = runtimeIndex.getObject(input.objectId);
    if (!sceneObject) {
      throw new Error(`Object "${input.objectId}" was not found in scene "${resolved.sceneId}".`);
    }

    const session = input.rememberFocus === false
      ? resolved.session
      : await this.updateSessionFocus(resolved.session, sceneObject.id);
    const relations = runtimeIndex
      .getRelationsForObject(sceneObject.id)
      .map((relation) => ({
        id: relation.id,
        type: relation.type,
        subjectId: relation.subjectId,
        objectId: relation.objectId,
        ...(relation.value !== undefined ? { value: relation.value } : {})
      }));
    const events = runtimeIndex
      .getEventsForObject(sceneObject.id)
      .slice(0, input.eventLimit ?? DEFAULT_EVENT_LIMIT)
      .map(buildEventSummary);

    return {
      session,
      sceneId: resolved.sceneId,
      object: buildObjectHit(sceneObject, { score: 1, reason: "Direct object description" }),
      relations,
      events
    };
  }

  async getStats(input = {}, options = {}) {
    const sceneId = input.sceneId;
    if (!sceneId) {
      const context = await this.buildRuntimeContext({
        sessionId: options.sessionId
      });
      return {
        session: context.session,
        ...(context.activeScene ? { sceneId: context.activeScene.sceneId, stats: context.activeScene.stats } : {})
      };
    }

    const resolved = await this.requireScene(sceneId, options.sessionId);
    return {
      session: resolved.session,
      sceneId: resolved.sceneId,
      stats: buildSceneStats(resolved.memory)
    };
  }

  async renderSceneSvg(input = {}, options = {}) {
    const resolved = await this.requireScene(input.sceneId, options.sessionId);
    return {
      session: resolved.session,
      sceneId: resolved.sceneId,
      svg: exportSceneToSvgString(resolved.memory.scene)
    };
  }

  async buildRuntimeContext(options = {}) {
    const session = await this.getSession(options.sessionId ?? this.defaultSessionId);
    const knownSceneIds = await this.getKnownSceneIds(session);
    const effectiveSession = withKnownSceneIds(session, knownSceneIds);

    if (!effectiveSession.activeSceneId) {
      return {
        session: effectiveSession,
        activeScene: null,
        summary: buildMemorySummary(effectiveSession, null)
      };
    }

    const memory = await this.repository.readScene(effectiveSession.activeSceneId);
    if (!memory) {
      return {
        session: effectiveSession,
        activeScene: null,
        summary: buildMemorySummary(effectiveSession, null)
      };
    }

    const runtimeIndex = new SceneRuntimeIndex(memory);
    const focusObjectId = effectiveSession.focusObjectId && runtimeIndex.getObject(effectiveSession.focusObjectId)
      ? effectiveSession.focusObjectId
      : getDefaultFocusObjectId(memory);
    const focusObject = focusObjectId ? runtimeIndex.getObject(focusObjectId) : null;
    const salientObjects = selectSalientObjects(memory.scene.objects).map((sceneObject) => buildObjectHit(sceneObject));
    const recentEvents = [...memory.events]
      .slice(-DEFAULT_RECENT_EVENT_LIMIT)
      .map(buildEventSummary);
    const activeScene = {
      sceneId: memory.scene.sceneId,
      stats: runtimeIndex.getStats(),
      focusObject: focusObject ? buildObjectHit(focusObject, { score: 1, reason: "Session focus" }) : null,
      salientObjects,
      recentEvents
    };

    return {
      session: effectiveSession,
      activeScene,
      summary: buildMemorySummary(effectiveSession, activeScene)
    };
  }

  async buildSceneContextXml(options = {}) {
    const context = await this.buildRuntimeContext(options);
    return buildSceneContextXml(context);
  }

  async getSession(sessionId = this.defaultSessionId) {
    const storedSession = await this.repository.readSession(sessionId);
    return storedSession ?? createEmptySession(sessionId, this.timeZone);
  }

  async getKnownSceneIds(session) {
    const storedSceneIds = await this.repository.listSceneIds();
    return uniqueValues([...(session.sceneIds ?? []), ...storedSceneIds]);
  }

  async requireScene(sceneId, sessionId = this.defaultSessionId) {
    const session = await this.getSession(sessionId);
    const resolvedSceneId = sceneId ?? session.activeSceneId;
    if (!resolvedSceneId) {
      throw new Error("No active scene is available in shared structured memory.");
    }

    const memory = await this.repository.readScene(resolvedSceneId);
    if (!memory) {
      throw new Error(`Scene "${resolvedSceneId}" was not found in shared structured memory.`);
    }

    const knownSceneIds = await this.getKnownSceneIds(session);
    return {
      session: withKnownSceneIds(session, knownSceneIds),
      sceneId: resolvedSceneId,
      memory
    };
  }

  async storeSceneMemory(memory, options = {}) {
    const validatedMemory = parseSceneMemory(memory);
    const sessionId = options.sessionId ?? this.defaultSessionId;
    const currentSession = await this.getSession(sessionId);
    const currentSceneIds = await this.getKnownSceneIds(currentSession);
    const activate = options.activate ?? true;
    const nextSession = SceneMemorySessionSchema.parse({
      sessionId,
      activeSceneId: activate ? validatedMemory.scene.sceneId : currentSession.activeSceneId,
      focusObjectId: activate
        ? resolvePreferredFocusObjectId(validatedMemory, options.focusObjectId)
        : currentSession.focusObjectId,
      sceneIds: uniqueValues([...currentSceneIds, validatedMemory.scene.sceneId]),
      updatedAt: nowTimestamp(this.timeZone),
      timeZone: this.timeZone
    });

    await this.repository.writeScene(validatedMemory.scene.sceneId, validatedMemory);
    await this.repository.writeSession(nextSession);
    if (options.snapshot ?? this.snapshotOnWrite) {
      await this.repository.writeSnapshot(validatedMemory.scene.sceneId, validatedMemory, {
        savedAt: nextSession.updatedAt,
        reason: options.reason
      });
    }

    return {
      session: nextSession,
      sceneId: validatedMemory.scene.sceneId,
      stats: buildSceneStats(validatedMemory)
    };
  }

  async updateFocusFromHits(session, hits, rememberFocus) {
    if (!rememberFocus || hits.length === 0) {
      return session;
    }

    return this.updateSessionFocus(session, hits[0].objectId);
  }

  async updateSessionFocus(session, objectId) {
    if (!objectId || session.focusObjectId === objectId) {
      return session;
    }

    const nextSession = SceneMemorySessionSchema.parse({
      ...session,
      focusObjectId: objectId,
      updatedAt: nowTimestamp(this.timeZone),
      timeZone: this.timeZone
    });

    await this.repository.writeSession(nextSession);
    return nextSession;
  }
}

export function buildSceneContextXml(context) {
  const root = create().ele("scene_context");
  root.ele("summary").txt(context.summary).up();

  const sessionElement = root.ele("session");
  sessionElement.att("id", context.session.sessionId);
  sessionElement.att("updated_at", context.session.updatedAt);
  sessionElement.att("time_zone", context.session.timeZone ?? DEFAULT_TIME_ZONE);
  if (context.session.activeSceneId) {
    sessionElement.ele("active_scene_id").txt(context.session.activeSceneId).up();
  }
  if (context.session.focusObjectId) {
    sessionElement.ele("focus_object_id").txt(context.session.focusObjectId).up();
  }
  const sceneIdsElement = sessionElement.ele("scene_ids");
  for (const sceneId of context.session.sceneIds ?? []) {
    sceneIdsElement.ele("item").txt(sceneId).up();
  }
  sceneIdsElement.up();
  sessionElement.up();

  if (context.activeScene) {
    const activeSceneElement = root.ele("active_scene");
    activeSceneElement.att("id", context.activeScene.sceneId);
    appendFlatObject(activeSceneElement.ele("stats"), context.activeScene.stats);
    if (context.activeScene.focusObject) {
      appendObjectHit(activeSceneElement.ele("focus_object"), context.activeScene.focusObject);
    }

    const salientObjectsElement = activeSceneElement.ele("salient_objects");
    for (const sceneObject of context.activeScene.salientObjects ?? []) {
      appendObjectHit(salientObjectsElement.ele("item"), sceneObject);
    }
    salientObjectsElement.up();

    const recentEventsElement = activeSceneElement.ele("recent_events");
    for (const eventRecord of context.activeScene.recentEvents ?? []) {
      appendFlatObject(recentEventsElement.ele("item"), eventRecord);
    }
    recentEventsElement.up();
    activeSceneElement.up();
  }

  return root.end({ prettyPrint: true, headless: true });
}

function appendFlatObject(element, value) {
  for (const [key, childValue] of Object.entries(value ?? {})) {
    if (childValue === undefined) {
      continue;
    }

    if (Array.isArray(childValue)) {
      const childElement = element.ele(key);
      for (const item of childValue) {
        childElement.ele("item").txt(String(item)).up();
      }
      childElement.up();
      continue;
    }

    if (childValue && typeof childValue === "object") {
      appendFlatObject(element.ele(key), childValue);
      continue;
    }

    element.ele(key).txt(String(childValue)).up();
  }
  element.up();
}

function appendObjectHit(element, value) {
  appendFlatObject(element, value);
}

function buildSceneStats(memory) {
  return new SceneRuntimeIndex(memory).getStats();
}

function buildObjectHit(sceneObject, options = {}) {
  if (!sceneObject) {
    return null;
  }

  const bounds = bboxFromGeometry(sceneObject.geometry);
  const center = centerFromGeometry(sceneObject.geometry);

  return {
    objectId: sceneObject.id,
    ...(sceneObject.label ? { label: sceneObject.label } : {}),
    ...(sceneObject.role ? { role: sceneObject.role } : {}),
    geometryKind: sceneObject.geometry.kind,
    bounds,
    center,
    traits: [...(sceneObject.behavior?.traits ?? [])],
    searchText: collectObjectSearchTexts(sceneObject),
    ...(options.score !== undefined ? { score: options.score } : {}),
    ...(options.reason ? { reason: options.reason } : {})
  };
}

function buildEventSummary(eventRecord) {
  return {
    id: eventRecord.id,
    type: eventRecord.type,
    time: eventRecord.time,
    ...(eventRecord.title ? { title: eventRecord.title } : {}),
    ...(eventRecord.targetId ? { targetId: eventRecord.targetId } : {}),
    targetIds: [...(eventRecord.targetIds ?? [])],
    summary: eventRecord.summary,
    stateChangeCount: eventRecord.stateChanges.length
  };
}

function buildMemorySummary(session, activeScene) {
  const sceneSummary = session.sceneIds.length > 0
    ? `Known scenes: ${session.sceneIds.join(", ")}.`
    : "Known scenes: none.";
  const activeSceneSummary = activeScene
    ? `Active scene ${activeScene.sceneId} has ${activeScene.stats.objectCount} objects, ${activeScene.stats.relationCount} relations, and ${activeScene.stats.eventCount} events.`
    : "No active scene is loaded.";
  const focusSummary = activeScene?.focusObject
    ? `Focus object: ${activeScene.focusObject.objectId}${activeScene.focusObject.label ? ` (${activeScene.focusObject.label})` : ""}.`
    : session.focusObjectId
      ? `Focus object: ${session.focusObjectId}.`
      : "Focus object: none.";
  const salientSummary = activeScene && activeScene.salientObjects.length > 0
    ? `Salient objects: ${activeScene.salientObjects.map((sceneObject) => sceneObject.objectId).join(", ")}.`
    : "";
  const eventSummary = activeScene && activeScene.recentEvents.length > 0
    ? `Recent events: ${activeScene.recentEvents.map((eventRecord) => eventRecord.id).join(", ")}.`
    : "";

  return [
    `Shared structured memory session "${session.sessionId}".`,
    sceneSummary,
    activeSceneSummary,
    focusSummary,
    salientSummary,
    eventSummary
  ]
    .filter(Boolean)
    .join(" ");
}

function createEmptySession(sessionId, timeZone) {
  return SceneMemorySessionSchema.parse({
    sessionId,
    sceneIds: [],
    updatedAt: nowTimestamp(timeZone),
    timeZone
  });
}

function resolvePreferredFocusObjectId(memory, requestedFocusObjectId) {
  if (requestedFocusObjectId && memory.scene.objects.some((sceneObject) => sceneObject.id === requestedFocusObjectId)) {
    return requestedFocusObjectId;
  }

  return getDefaultFocusObjectId(memory);
}

function selectSalientObjects(sceneObjects) {
  const primaryObjects = sceneObjects.filter((sceneObject) => !isContainerObject(sceneObject) && !isConnectorObject(sceneObject));
  return (primaryObjects.length > 0 ? primaryObjects : sceneObjects).slice(0, DEFAULT_SALIENT_OBJECT_LIMIT);
}

function uniqueValues(values) {
  return [...new Set(values.filter((value) => typeof value === "string" && value.length > 0))];
}

function withKnownSceneIds(session, sceneIds) {
  return SceneMemorySessionSchema.parse({
    ...session,
    sceneIds
  });
}

function nowTimestamp(timeZone) {
  return formatZonedTimestamp(Date.now(), timeZone);
}

function assertKnownEventTargets(eventRecord, knownObjectIds, sceneId) {
  const referencedObjectIds = new Set([
    eventRecord.targetId,
    ...(eventRecord.targetIds ?? []),
    ...eventRecord.stateChanges.map((stateChange) => stateChange.objectId)
  ].filter(Boolean));

  for (const objectId of referencedObjectIds) {
    if (!knownObjectIds.has(objectId)) {
      throw new Error(`Event "${eventRecord.id}" references unknown object "${objectId}" in scene "${sceneId}".`);
    }
  }
}
