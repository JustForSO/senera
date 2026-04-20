import { describe, expect, it } from "vitest";

import { buildDemoSceneMemory } from "@/demo/SceneData";
import { compileSceneQuery } from "@/query/SceneQueryCompiler";
import { SceneQueryEngine } from "@/query/SceneQueryEngine";

describe("SceneQueryCompiler", () => {
  it("compiles offset queries into an AST plan", () => {
    const plan = compileSceneQuery("What is 40 units right of Ref#Power?");

    expect(plan.expression.kind).toBe("FindAtOffset");
    if (plan.expression.kind === "FindAtOffset") {
      expect(plan.expression.anchor.reference).toBe("Ref#Power");
      expect(plan.expression.direction).toBe("Right");
      expect(plan.expression.distance).toBe(40);
    }
  });

  it("executes event queries through the engine", () => {
    const memory = buildDemoSceneMemory();
    const engine = new SceneQueryEngine(memory.scene, memory.events);
    const result = engine.query("Ref#Power 发生过什么？");

    expect(result.mode).toBe("EventLookup");
    expect(result.hits[0]?.objectId).toBe("Ref#Power");
    expect(result.matchedEvents?.[0]?.id).toBe("Event#PowerToggle");
  });
});

