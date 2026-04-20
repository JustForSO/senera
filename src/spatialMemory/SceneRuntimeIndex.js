import { bboxFromGeometry, centerFromGeometry, pointInGeometry } from "./GeometryMath.js";
import {
  canSearchObject,
  canUseObjectAsSpatialTarget,
  collectObjectSearchTexts,
  isConnectorObject,
  isContainerObject
} from "./ObjectSemantics.js";
import {
  resolveSceneRuntimeProfile
} from "./SceneRuntimeProfile.js";
import { normalizeSceneSearchText, tokenizeSceneSearchText } from "./SceneSearchText.js";

function buildSceneMemory(scene, events) {
  return { scene, events };
}

function collectSearchFields(sceneObject) {
  if (!canSearchObject(sceneObject)) {
    return [];
  }

  return collectObjectSearchTexts(sceneObject)
    .map(normalizeSceneSearchText)
    .filter(Boolean);
}

function buildCellSize(scene, profile) {
  const objectCount = Math.max(1, scene.objects.length);
  const viewportArea = Math.max(1, scene.viewport.width * scene.viewport.height);
  const heuristicSize = Math.sqrt(viewportArea / (objectCount * profile.spatial.cellDensityFactor));
  return Math.max(profile.spatial.minCellSize, Math.min(profile.spatial.maxCellSize, heuristicSize));
}

function buildCellKey(column, row) {
  return `${column}:${row}`;
}

function axisCells(minValue, maxValue, cellSize) {
  const start = Math.floor(minValue / cellSize);
  const end = Math.floor(maxValue / cellSize);
  const values = [];
  for (let current = start; current <= end; current += 1) {
    values.push(current);
  }
  return values;
}

function parseEventOrderValue(time, ordinal) {
  const parsed = Date.parse(time);
  if (Number.isFinite(parsed)) {
    return parsed;
  }

  if (time.startsWith("T+")) {
    const fallback = Number.parseFloat(time.slice(2));
    if (Number.isFinite(fallback)) {
      return fallback;
    }
  }

  return ordinal;
}

function sortEventsByTime(events) {
  return events
    .map((eventRecord, ordinal) => ({
      eventRecord,
      ordinal,
      orderValue: parseEventOrderValue(eventRecord.time, ordinal)
    }))
    .sort((first, second) => first.orderValue - second.orderValue || first.ordinal - second.ordinal)
    .map((entry) => entry.eventRecord);
}

function summarizeTimeRange(events) {
  if (events.length === 0) {
    return {};
  }

  const orderedEvents = sortEventsByTime(events);
  const timeStart = orderedEvents[0]?.time;
  const timeEnd = orderedEvents.at(-1)?.time;

  return {
    ...(timeStart ? { timeStart } : {}),
    ...(timeEnd ? { timeEnd } : {})
  };
}

function shouldIncludeForSpatialLookup(sceneObject, options) {
  if (canUseObjectAsSpatialTarget(sceneObject)) {
    return true;
  }

  if ((options.includeConnectors ?? false) && isConnectorObject(sceneObject)) {
    return true;
  }

  if ((options.includeContainers ?? false) && isContainerObject(sceneObject)) {
    return true;
  }

  return false;
}

export class SceneRuntimeIndex {
  constructor(sceneOrMemory, events = []) {
    const memory = "scene" in sceneOrMemory ? sceneOrMemory : buildSceneMemory(sceneOrMemory, events);
    this.scene = memory.scene;
    this.events = sortEventsByTime(memory.events);
    this.relations = [...memory.scene.relations];
    this.profile = resolveSceneRuntimeProfile(memory.scene.runtime);
    this.objectById = new Map(memory.scene.objects.map((sceneObject) => [sceneObject.id, sceneObject]));
    this.indexedObjects = new Map();
    this.eventsByObjectId = new Map();
    this.relationsByObjectId = new Map();
    this.neighborIdsByObjectId = new Map();
    this.searchIndex = new Map();
    this.spatialCells = new Map();
    this.cellSize = buildCellSize(memory.scene, this.profile);

    this.indexObjects(memory.scene.objects);
    this.indexEvents(this.events);
    this.indexRelations(this.relations);
    this.stats = this.buildStats();
  }

  getObject(objectId) {
    return this.objectById.get(objectId);
  }

  getObjects() {
    return [...this.scene.objects];
  }

  getEventsForObject(objectId) {
    return this.eventsByObjectId.get(objectId) ?? [];
  }

  getRelationsForObject(objectId) {
    return this.relationsByObjectId.get(objectId) ?? [];
  }

  getNeighborIds(objectId) {
    return [...(this.neighborIdsByObjectId.get(objectId) ?? new Set())].sort((first, second) => first.localeCompare(second));
  }

  getStats() {
    return this.stats;
  }

  searchObjects(rawInput, limit = this.profile.search.defaultLimit) {
    const queryTokens = tokenizeSceneSearchText(rawInput);
    if (queryTokens.length === 0) {
      return [];
    }

    const candidateIds = new Set();
    for (const token of queryTokens) {
      for (const objectId of this.searchIndex.get(token) ?? []) {
        candidateIds.add(objectId);
      }
    }

    const normalizedQuery = normalizeSceneSearchText(rawInput);
    return [...candidateIds]
      .map((objectId) => {
        const entry = this.indexedObjects.get(objectId);
        if (!entry) {
          return undefined;
        }

        const matchedTokens = queryTokens.filter((token) => entry.tokenSet.has(token));
        if (matchedTokens.length === 0) {
          return undefined;
        }

        const exactFieldBoost = entry.normalizedFields.some((field) => field === normalizedQuery)
          ? this.profile.search.exactFieldBoost
          : 0;
        const containmentBoost = entry.normalizedFields.some((field) => field.includes(normalizedQuery))
          ? this.profile.search.containmentBoost
          : 0;
        const specificityBoost =
          (1 / Math.max(1, entry.bounds.width * entry.bounds.height)) * this.profile.search.specificityWeight;

        return {
          objectId,
          score: matchedTokens.length / queryTokens.length + exactFieldBoost + containmentBoost + specificityBoost,
          matchedTokens
        };
      })
      .filter(Boolean)
      .sort((first, second) => second.score - first.score)
      .slice(0, limit);
  }

  findObjectsContainingPoint(point, options = {}) {
    const candidateIds = this.getNearbyCellObjectIds(point);
    const filteredObjects = [...candidateIds]
      .map((objectId) => this.objectById.get(objectId))
      .filter(Boolean)
      .filter((sceneObject) => shouldIncludeForSpatialLookup(sceneObject, options))
      .filter((sceneObject) => pointInGeometry(point, sceneObject.geometry))
      .sort((first, second) => this.objectSpecificity(second) - this.objectSpecificity(first));

    return filteredObjects.slice(0, options.limit ?? filteredObjects.length);
  }

  findNearestObjects(point, options = {}) {
    return this.scene.objects
      .filter((sceneObject) => shouldIncludeForSpatialLookup(sceneObject, options))
      .map((sceneObject) => {
        const center = centerFromGeometry(sceneObject.geometry);
        return {
          sceneObject,
          distance: Math.hypot(center.x - point.x, center.y - point.y)
        };
      })
      .sort((first, second) => first.distance - second.distance)
      .slice(0, options.limit ?? this.profile.spatial.offsetNearestLimit)
      .map((entry) => entry.sceneObject);
  }

  findObjectsAtOffset(targetId, direction, distance) {
    const target = this.getObject(targetId);
    if (!target) {
      return undefined;
    }

    const bounds = bboxFromGeometry(target.geometry);
    const center = centerFromGeometry(target.geometry);
    const anchorPoint =
      direction === "Right"
        ? { x: bounds.x + bounds.width + distance, y: center.y }
        : direction === "Left"
          ? { x: bounds.x - distance, y: center.y }
          : direction === "Above"
            ? { x: center.x, y: bounds.y - distance }
            : { x: center.x, y: bounds.y + bounds.height + distance };

    const directHits = this.findObjectsContainingPoint(anchorPoint, {
      includeConnectors: false,
      includeContainers: false,
      limit: this.profile.spatial.offsetDirectHitLimit
    });

    return {
      anchorPoint,
      hits:
        directHits.length > 0
          ? directHits
          : this.findNearestObjects(anchorPoint, {
              includeConnectors: false,
              includeContainers: false,
              limit: this.profile.spatial.offsetNearestLimit
            })
    };
  }

  indexObjects(objects) {
    for (const sceneObject of objects) {
      const bounds = bboxFromGeometry(sceneObject.geometry);
      const normalizedFields = collectSearchFields(sceneObject);
      const tokenSet = new Set(normalizedFields.flatMap((field) => tokenizeSceneSearchText(field)));

      this.indexedObjects.set(sceneObject.id, {
        sceneObject,
        bounds,
        normalizedFields,
        tokenSet
      });

      for (const token of tokenSet) {
        if (!this.searchIndex.has(token)) {
          this.searchIndex.set(token, new Set());
        }
        this.searchIndex.get(token).add(sceneObject.id);
      }

      const columns = axisCells(bounds.x, bounds.x + bounds.width, this.cellSize);
      const rows = axisCells(bounds.y, bounds.y + bounds.height, this.cellSize);
      for (const column of columns) {
        for (const row of rows) {
          const key = buildCellKey(column, row);
          if (!this.spatialCells.has(key)) {
            this.spatialCells.set(key, new Set());
          }
          this.spatialCells.get(key).add(sceneObject.id);
        }
      }
    }
  }

  indexEvents(events) {
    for (const eventRecord of events) {
      const targetIds = new Set(eventRecord.targetIds);
      if (eventRecord.targetId) {
        targetIds.add(eventRecord.targetId);
      }

      for (const targetId of targetIds) {
        this.pushEvent(targetId, eventRecord);
      }

      for (const stateChange of eventRecord.stateChanges) {
        this.pushEvent(stateChange.objectId, eventRecord);
      }
    }
  }

  indexRelations(relations) {
    for (const relation of relations) {
      this.pushRelation(relation.subjectId, relation);
      this.pushRelation(relation.objectId, relation);
      this.pushNeighbor(relation.subjectId, relation.objectId);
      this.pushNeighbor(relation.objectId, relation.subjectId);
    }
  }

  buildStats() {
    return {
      objectCount: this.scene.objects.length,
      relationCount: this.relations.length,
      eventCount: this.events.length,
      searchableTokenCount: this.searchIndex.size,
      spatialCellCount: this.spatialCells.size,
      linkedObjectCount: [...this.neighborIdsByObjectId.values()].filter((neighborIds) => neighborIds.size > 0).length,
      ...summarizeTimeRange(this.events)
    };
  }

  getNearbyCellObjectIds(point) {
    const column = Math.floor(point.x / this.cellSize);
    const row = Math.floor(point.y / this.cellSize);
    const candidateIds = new Set();

    for (
      let columnOffset = -this.profile.spatial.neighborhoodRadius;
      columnOffset <= this.profile.spatial.neighborhoodRadius;
      columnOffset += 1
    ) {
      for (
        let rowOffset = -this.profile.spatial.neighborhoodRadius;
        rowOffset <= this.profile.spatial.neighborhoodRadius;
        rowOffset += 1
      ) {
        const key = buildCellKey(column + columnOffset, row + rowOffset);
        for (const objectId of this.spatialCells.get(key) ?? []) {
          candidateIds.add(objectId);
        }
      }
    }

    if (candidateIds.size === 0) {
      for (const objectId of this.objectById.keys()) {
        candidateIds.add(objectId);
      }
    }

    return candidateIds;
  }

  objectSpecificity(sceneObject) {
    const bounds = this.indexedObjects.get(sceneObject.id)?.bounds ?? bboxFromGeometry(sceneObject.geometry);
    return 1 / Math.max(1, bounds.width * bounds.height);
  }

  pushEvent(objectId, eventRecord) {
    if (!this.eventsByObjectId.has(objectId)) {
      this.eventsByObjectId.set(objectId, []);
    }

    const bucket = this.eventsByObjectId.get(objectId);
    if (!bucket.some((item) => item.id === eventRecord.id)) {
      bucket.push(eventRecord);
    }
  }

  pushRelation(objectId, relation) {
    if (!this.relationsByObjectId.has(objectId)) {
      this.relationsByObjectId.set(objectId, []);
    }

    this.relationsByObjectId.get(objectId).push(relation);
  }

  pushNeighbor(objectId, neighborId) {
    if (!this.neighborIdsByObjectId.has(objectId)) {
      this.neighborIdsByObjectId.set(objectId, new Set());
    }

    this.neighborIdsByObjectId.get(objectId).add(neighborId);
  }
}
