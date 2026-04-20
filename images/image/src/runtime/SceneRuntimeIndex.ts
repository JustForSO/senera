import { bboxFromGeometry, centerFromGeometry, type Direction, pointInGeometry } from "@/spatial/GeometryMath";
import {
  canSearchObject,
  canUseObjectAsSpatialTarget,
  collectObjectSearchTexts,
  isConnectorObject,
  isContainerObject
} from "@/spatial/ObjectSemantics";
import { buildSceneQueryCompileOptions, resolveSceneRuntimeProfile, type ResolvedSceneRuntimeProfile } from "@/runtime/SceneRuntimeProfile";
import { normalizeSceneSearchText, tokenizeSceneSearchText } from "@/runtime/SceneSearchText";
import type { EventRecord, Point, SceneIr, SceneMemory, SceneObject } from "@/spatial/SpatialIr";

export type SceneRelation = SceneIr["relations"][number];

export interface SceneRuntimeSearchHit {
  objectId: string;
  score: number;
  matchedTokens: string[];
}

export interface SceneRuntimeLookupOptions {
  includeConnectors?: boolean;
  includeContainers?: boolean;
  limit?: number;
}

export interface SceneRuntimeStats {
  objectCount: number;
  relationCount: number;
  eventCount: number;
  searchableTokenCount: number;
  spatialCellCount: number;
  linkedObjectCount: number;
  timeStart?: string;
  timeEnd?: string;
}

interface IndexedObjectEntry {
  sceneObject: SceneObject;
  bounds: ReturnType<typeof bboxFromGeometry>;
  normalizedFields: string[];
  tokenSet: Set<string>;
}

function buildSceneMemory(scene: SceneIr, events: EventRecord[]): SceneMemory {
  return { scene, events };
}

function collectSearchFields(sceneObject: SceneObject): string[] {
  if (!canSearchObject(sceneObject)) {
    return [];
  }

  return collectObjectSearchTexts(sceneObject)
    .map(normalizeSceneSearchText)
    .filter(Boolean);
}

function buildCellSize(scene: SceneIr, profile: ResolvedSceneRuntimeProfile): number {
  const objectCount = Math.max(1, scene.objects.length);
  const viewportArea = Math.max(1, scene.viewport.width * scene.viewport.height);
  const heuristicSize = Math.sqrt(viewportArea / (objectCount * profile.spatial.cellDensityFactor));
  return Math.max(profile.spatial.minCellSize, Math.min(profile.spatial.maxCellSize, heuristicSize));
}

function buildCellKey(column: number, row: number): string {
  return `${column}:${row}`;
}

function axisCells(minValue: number, maxValue: number, cellSize: number): number[] {
  const start = Math.floor(minValue / cellSize);
  const end = Math.floor(maxValue / cellSize);
  const values: number[] = [];
  for (let current = start; current <= end; current += 1) {
    values.push(current);
  }
  return values;
}

function parseEventOrderValue(time: string, ordinal: number): number {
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

function sortEventsByTime(events: EventRecord[]): EventRecord[] {
  return events
    .map((eventRecord, ordinal) => ({
      eventRecord,
      ordinal,
      orderValue: parseEventOrderValue(eventRecord.time, ordinal)
    }))
    .sort((first, second) => first.orderValue - second.orderValue || first.ordinal - second.ordinal)
    .map((entry) => entry.eventRecord);
}

function summarizeTimeRange(events: EventRecord[]): Pick<SceneRuntimeStats, "timeStart" | "timeEnd"> {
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

function shouldIncludeForSpatialLookup(sceneObject: SceneObject, options: SceneRuntimeLookupOptions): boolean {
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
  public readonly scene: SceneIr;
  public readonly events: EventRecord[];
  public readonly relations: SceneRelation[];
  public readonly profile: ResolvedSceneRuntimeProfile;

  private readonly objectById: Map<string, SceneObject>;
  private readonly indexedObjects: Map<string, IndexedObjectEntry>;
  private readonly eventsByObjectId: Map<string, EventRecord[]>;
  private readonly relationsByObjectId: Map<string, SceneRelation[]>;
  private readonly neighborIdsByObjectId: Map<string, Set<string>>;
  private readonly searchIndex: Map<string, Set<string>>;
  private readonly spatialCells: Map<string, Set<string>>;
  private readonly cellSize: number;
  private readonly stats: SceneRuntimeStats;

  public constructor(memory: SceneMemory);
  public constructor(scene: SceneIr, events?: EventRecord[]);
  public constructor(sceneOrMemory: SceneIr | SceneMemory, events: EventRecord[] = []) {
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

  public getObject(objectId: string): SceneObject | undefined {
    return this.objectById.get(objectId);
  }

  public getObjects(): SceneObject[] {
    return [...this.scene.objects];
  }

  public getEventsForObject(objectId: string): EventRecord[] {
    return this.eventsByObjectId.get(objectId) ?? [];
  }

  public getRelationsForObject(objectId: string): SceneRelation[] {
    return this.relationsByObjectId.get(objectId) ?? [];
  }

  public getNeighborIds(objectId: string): string[] {
    return [...(this.neighborIdsByObjectId.get(objectId) ?? new Set())].sort((first, second) => first.localeCompare(second));
  }

  public getStats(): SceneRuntimeStats {
    return this.stats;
  }

  public getQueryCompileOptions() {
    return buildSceneQueryCompileOptions(this.profile);
  }

  public searchObjects(rawInput: string, limit = this.profile.search.defaultLimit): SceneRuntimeSearchHit[] {
    const queryTokens = tokenizeSceneSearchText(rawInput);
    if (queryTokens.length === 0) {
      return [];
    }

    const candidateIds = new Set<string>();
    for (const token of queryTokens) {
      for (const objectId of this.searchIndex.get(token) ?? []) {
        candidateIds.add(objectId);
      }
    }

    const normalizedQuery = normalizeSceneSearchText(rawInput);
    return [...candidateIds]
      .map<SceneRuntimeSearchHit | undefined>((objectId) => {
        const entry = this.indexedObjects.get(objectId);
        if (!entry) {
          return undefined;
        }

        const matchedTokens = queryTokens.filter((token) => entry.tokenSet.has(token));
        if (matchedTokens.length === 0) {
          return undefined;
        }

        const exactFieldBoost = entry.normalizedFields.some((field) => field === normalizedQuery) ? this.profile.search.exactFieldBoost : 0;
        const containmentBoost = entry.normalizedFields.some((field) => field.includes(normalizedQuery)) ? this.profile.search.containmentBoost : 0;
        const specificityBoost = (1 / Math.max(1, entry.bounds.width * entry.bounds.height)) * this.profile.search.specificityWeight;

        return {
          objectId,
          score: matchedTokens.length / queryTokens.length + exactFieldBoost + containmentBoost + specificityBoost,
          matchedTokens
        };
      })
      .filter((hit): hit is SceneRuntimeSearchHit => Boolean(hit))
      .sort((first, second) => second.score - first.score)
      .slice(0, limit);
  }

  public findObjectsContainingPoint(point: Point, options: SceneRuntimeLookupOptions = {}): SceneObject[] {
    const candidateIds = this.getNearbyCellObjectIds(point);
    const filteredObjects = [...candidateIds]
      .map((objectId) => this.objectById.get(objectId))
      .filter((sceneObject): sceneObject is SceneObject => Boolean(sceneObject))
      .filter((sceneObject) => shouldIncludeForSpatialLookup(sceneObject, options))
      .filter((sceneObject) => pointInGeometry(point, sceneObject.geometry))
      .sort((first, second) => this.objectSpecificity(second) - this.objectSpecificity(first));

    return filteredObjects.slice(0, options.limit ?? filteredObjects.length);
  }

  public findNearestObjects(point: Point, options: SceneRuntimeLookupOptions = {}): SceneObject[] {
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

  public findObjectsAtOffset(targetId: string, direction: Direction, distance: number) {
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

  private indexObjects(objects: SceneObject[]): void {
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
        this.searchIndex.get(token)!.add(sceneObject.id);
      }

      const columns = axisCells(bounds.x, bounds.x + bounds.width, this.cellSize);
      const rows = axisCells(bounds.y, bounds.y + bounds.height, this.cellSize);
      for (const column of columns) {
        for (const row of rows) {
          const key = buildCellKey(column, row);
          if (!this.spatialCells.has(key)) {
            this.spatialCells.set(key, new Set());
          }
          this.spatialCells.get(key)!.add(sceneObject.id);
        }
      }
    }
  }

  private indexEvents(events: EventRecord[]): void {
    for (const eventRecord of events) {
      const targetIds = new Set<string>(eventRecord.targetIds);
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

  private indexRelations(relations: SceneRelation[]): void {
    for (const relation of relations) {
      this.pushRelation(relation.subjectId, relation);
      this.pushRelation(relation.objectId, relation);
      this.pushNeighbor(relation.subjectId, relation.objectId);
      this.pushNeighbor(relation.objectId, relation.subjectId);
    }
  }

  private buildStats(): SceneRuntimeStats {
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

  private getNearbyCellObjectIds(point: Point): Set<string> {
    const column = Math.floor(point.x / this.cellSize);
    const row = Math.floor(point.y / this.cellSize);
    const candidateIds = new Set<string>();

    for (let columnOffset = -this.profile.spatial.neighborhoodRadius; columnOffset <= this.profile.spatial.neighborhoodRadius; columnOffset += 1) {
      for (let rowOffset = -this.profile.spatial.neighborhoodRadius; rowOffset <= this.profile.spatial.neighborhoodRadius; rowOffset += 1) {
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

  private objectSpecificity(sceneObject: SceneObject): number {
    const bounds = this.indexedObjects.get(sceneObject.id)?.bounds ?? bboxFromGeometry(sceneObject.geometry);
    return 1 / Math.max(1, bounds.width * bounds.height);
  }

  private pushEvent(objectId: string, eventRecord: EventRecord): void {
    if (!this.eventsByObjectId.has(objectId)) {
      this.eventsByObjectId.set(objectId, []);
    }

    const bucket = this.eventsByObjectId.get(objectId)!;
    if (!bucket.some((item) => item.id === eventRecord.id)) {
      bucket.push(eventRecord);
    }
  }

  private pushRelation(objectId: string, relation: SceneRelation): void {
    if (!this.relationsByObjectId.has(objectId)) {
      this.relationsByObjectId.set(objectId, []);
    }

    this.relationsByObjectId.get(objectId)!.push(relation);
  }

  private pushNeighbor(objectId: string, neighborId: string): void {
    if (!this.neighborIdsByObjectId.has(objectId)) {
      this.neighborIdsByObjectId.set(objectId, new Set());
    }

    this.neighborIdsByObjectId.get(objectId)!.add(neighborId);
  }
}
