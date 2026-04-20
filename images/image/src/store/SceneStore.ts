import { create } from "zustand";

import { buildDemoSceneMemory } from "@/demo/SceneData";
import { SceneQueryEngine, type SceneQueryResult } from "@/query/SceneQueryEngine";
import { buildDefaultSceneQueryText } from "@/query/SceneQueryExamples";
import { SceneRuntimeIndex } from "@/runtime/SceneRuntimeIndex";

const initialSceneMemory = buildDemoSceneMemory();

interface SceneStoreState {
  queryText: string;
  queryResult: SceneQueryResult | undefined;
  selectedObjectId: string | undefined;
  setQueryText: (nextValue: string) => void;
  selectObject: (objectId: string | undefined) => void;
  runQuery: () => void;
}

export const SceneMemory = initialSceneMemory;
export const SceneIndex = new SceneRuntimeIndex(SceneMemory);
export const SceneEngine = new SceneQueryEngine(SceneIndex);

export const useSceneStore = create<SceneStoreState>((set, get) => ({
  queryText: buildDefaultSceneQueryText(SceneMemory, SceneIndex.profile),
  queryResult: undefined,
  selectedObjectId: undefined,
  setQueryText: (nextValue) => set({ queryText: nextValue }),
  selectObject: (objectId) => set({ selectedObjectId: objectId }),
  runQuery: () => {
    const queryResult = SceneEngine.query(get().queryText);
    set({
      queryResult,
      selectedObjectId: queryResult.hits[0]?.objectId ?? get().selectedObjectId
    });
  }
}));
