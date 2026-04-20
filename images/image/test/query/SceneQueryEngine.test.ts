import { describe, expect, it } from "vitest";

import { SceneQueryEngine } from "@/query/SceneQueryEngine";
import { buildDemoSceneMemory } from "@/demo/SceneData";

describe("SceneQueryEngine", () => {
  it("resolves an offset query against the object geometry", () => {
    const engine = new SceneQueryEngine(buildDemoSceneMemory().scene);
    const result = engine.query("What is 40 units right of Ref#Power?");

    expect(result.mode).toBe("OffsetLookup");
    expect(result.hits[0]?.objectId).toBe("Ref#Fuse");
  });
});

