import { compileSceneQuery } from "@/query/SceneQueryCompiler";
import { SceneQueryExecutor, type QueryHit, type SceneQueryResult } from "@/query/SceneQueryExecutor";
import { resolveSceneRuntimeIndex } from "@/runtime/SceneRuntimeInput";
import { SceneRuntimeIndex } from "@/runtime/SceneRuntimeIndex";
import type { EventRecord, SceneIr, SceneMemory, SceneObject } from "@/spatial/SpatialIr";
import type { SceneQueryPlan } from "@/query/SceneQueryAst";
import type { Direction } from "@/spatial/GeometryMath";

export type { QueryHit, SceneQueryResult } from "@/query/SceneQueryExecutor";
export type { SceneQueryPlan } from "@/query/SceneQueryAst";

export class SceneQueryEngine {
  private readonly executor: SceneQueryExecutor;
  private readonly runtimeIndex: SceneRuntimeIndex;

  public constructor(sceneOrRuntime: SceneIr | SceneMemory | SceneRuntimeIndex, events: EventRecord[] = []) {
    this.runtimeIndex = resolveSceneRuntimeIndex(sceneOrRuntime, events);
    this.executor = new SceneQueryExecutor(this.runtimeIndex);
  }

  public compile(input: string): SceneQueryPlan {
    return compileSceneQuery(input, this.runtimeIndex.getQueryCompileOptions());
  }

  public execute(plan: SceneQueryPlan): SceneQueryResult {
    return this.executor.execute(plan);
  }

  public query(input: string): SceneQueryResult {
    return this.execute(this.compile(input));
  }

  public getObject(objectId: string): SceneObject | undefined {
    return this.executor.getObject(objectId);
  }

  public describeObjectLocation(objectId: string): string | undefined {
    return this.executor.describeObjectLocation(objectId);
  }

  public searchObjects(rawInput: string, limit?: number): QueryHit[] {
    return this.executor.searchObjects(rawInput, limit);
  }

  public findObjectsAtOffset(targetId: string, direction: Direction, distance: number) {
    return this.executor.findObjectsAtOffset(targetId, direction, distance);
  }
}
