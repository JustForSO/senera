import { bboxFromGeometry, centerFromGeometry, type Direction } from "@/spatial/GeometryMath";
import type { SceneQueryPlan } from "@/query/SceneQueryAst";
import { resolveSceneRuntimeIndex } from "@/runtime/SceneRuntimeInput";
import { SceneRuntimeIndex } from "@/runtime/SceneRuntimeIndex";
import type { EventRecord, Point, SceneIr, SceneMemory, SceneObject } from "@/spatial/SpatialIr";

export interface QueryHit {
  objectId: string;
  score: number;
  reason: string;
}

export interface SceneQueryResult {
  mode: "OffsetLookup" | "ReferenceLookup" | "LabelSearch" | "EventLookup";
  summary: string;
  hits: QueryHit[];
  diagnostics: string[];
  plan: SceneQueryPlan;
  anchorObjectId?: string;
  anchorPoint?: Point;
  matchedEvents?: EventRecord[];
}

export class SceneQueryExecutor {
  private readonly runtimeIndex: SceneRuntimeIndex;

  public constructor(sceneOrRuntime: SceneIr | SceneMemory | SceneRuntimeIndex, events: EventRecord[] = []) {
    this.runtimeIndex = resolveSceneRuntimeIndex(sceneOrRuntime, events);
  }

  public getObject(objectId: string): SceneObject | undefined {
    return this.runtimeIndex.getObject(objectId);
  }

  public describeObjectLocation(objectId: string): string | undefined {
    const sceneObject = this.getObject(objectId);
    if (!sceneObject) {
      return undefined;
    }

    const bounds = bboxFromGeometry(sceneObject.geometry);
    const center = centerFromGeometry(sceneObject.geometry);
    const label = sceneObject.label ? `${sceneObject.label} (${sceneObject.id})` : sceneObject.id;

    return `${label} is centered at (${center.x.toFixed(1)}, ${center.y.toFixed(1)}) with bounds [${bounds.x.toFixed(1)}, ${bounds.y.toFixed(1)}, ${bounds.width.toFixed(1)}, ${bounds.height.toFixed(1)}].`;
  }

  public searchObjects(rawInput: string, limit = this.runtimeIndex.profile.search.defaultLimit): QueryHit[] {
    return this.runtimeIndex.searchObjects(rawInput, limit).map((hit) => ({
      objectId: hit.objectId,
      score: hit.score,
      reason: `Matched semantic tokens: ${hit.matchedTokens.join(", ")}`
    }));
  }

  public findObjectsAtOffset(targetId: string, direction: Direction, distance: number) {
    const lookupResult = this.runtimeIndex.findObjectsAtOffset(targetId, direction, distance);
    if (!lookupResult) {
      return undefined;
    }

    return {
      anchorPoint: lookupResult.anchorPoint,
      hits: lookupResult.hits.map<QueryHit>((sceneObject) => {
        const bounds = bboxFromGeometry(sceneObject.geometry);
        return {
          objectId: sceneObject.id,
          score: 1 / Math.max(1, bounds.width * bounds.height),
          reason: "Resolved from runtime spatial index"
        };
      })
    };
  }

  public execute(plan: SceneQueryPlan): SceneQueryResult {
    switch (plan.expression.kind) {
      case "FindAtOffset": {
        const lookupResult = this.findObjectsAtOffset(plan.expression.anchor.reference, plan.expression.direction, plan.expression.distance);

        if (!lookupResult) {
          return {
            mode: "OffsetLookup",
            summary: `Target ${plan.expression.anchor.reference} was not found in the scene.`,
            hits: [],
            diagnostics: [...plan.diagnostics, "The anchor object reference did not resolve."],
            plan
          };
        }

        return {
          mode: "OffsetLookup",
          summary:
            lookupResult.hits.length > 0
              ? `At ${plan.expression.distance} units ${plan.expression.direction.toLowerCase()} of ${plan.expression.anchor.reference}, the best match is ${lookupResult.hits.map((hit) => hit.objectId).join(", ")}.`
              : `No object was found near the requested offset from ${plan.expression.anchor.reference}.`,
          hits: lookupResult.hits,
          diagnostics:
            lookupResult.hits.length > 0
              ? plan.diagnostics
              : [...plan.diagnostics, "Offset anchor did not fall inside any object geometry."],
          plan,
          anchorObjectId: plan.expression.anchor.reference,
          anchorPoint: lookupResult.anchorPoint
        };
      }
      case "DescribeObject": {
        const locationDescription = this.describeObjectLocation(plan.expression.selector.reference);
        return {
          mode: "ReferenceLookup",
          summary: locationDescription ?? `Object ${plan.expression.selector.reference} was not found in the scene.`,
          hits: locationDescription
            ? [{ objectId: plan.expression.selector.reference, score: 1, reason: "Direct reference lookup" }]
            : [],
          diagnostics: locationDescription ? plan.diagnostics : [...plan.diagnostics, "The reference lookup returned no object."],
          plan
        };
      }
      case "ListEvents": {
        const matchedEvents = plan.expression.selector
          ? this.runtimeIndex.getEventsForObject(plan.expression.selector.reference).slice(0, plan.expression.limit)
          : this.runtimeIndex.events.slice(0, plan.expression.limit);
        const targetId = plan.expression.selector?.reference;

        return {
          mode: "EventLookup",
          summary: targetId
            ? matchedEvents.length > 0
              ? `${targetId} has ${matchedEvents.length} related event(s): ${matchedEvents.map((eventRecord) => eventRecord.id).join(", ")}.`
              : `No events were found for ${targetId}.`
            : matchedEvents.length > 0
              ? `Found ${matchedEvents.length} event(s) in the scene timeline.`
              : "No events were found in the scene.",
          hits: targetId ? [{ objectId: targetId, score: 1, reason: "Event lookup anchor" }] : [],
          diagnostics: matchedEvents.length > 0 ? plan.diagnostics : [...plan.diagnostics, "The event lookup returned no records."],
          plan,
          ...(matchedEvents.length > 0 ? { matchedEvents } : {})
        };
      }
      case "SearchObjects": {
        const hits = this.searchObjects(plan.expression.text, plan.expression.limit);
        return {
          mode: "LabelSearch",
          summary: hits.length > 0 ? `Matched ${hits.length} object(s): ${hits.map((hit) => hit.objectId).join(", ")}.` : "No object matched the provided query.",
          hits,
          diagnostics: hits.length > 0 ? plan.diagnostics : [...plan.diagnostics, "Try using an object reference from the current scene."],
          plan
        };
      }
    }
  }
}
