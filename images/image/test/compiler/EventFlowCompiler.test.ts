import { describe, expect, it } from "vitest";

import { compileSceneMemoryFromEventFlow } from "@/compiler/eventFlow/EventFlowCompiler";
import { SceneQueryEngine } from "@/query/SceneQueryEngine";
import { compileSceneMemoryFromText, parseEventFlowTextToRecords } from "@/compiler/TextSceneCompiler";

describe("EventFlowCompiler", () => {
  it("compiles structured event flow records into scene memory", () => {
    const memory = compileSceneMemoryFromEventFlow({
      sceneId: "CompiledFlow",
      records: [
        { time: "2026-04-01T09:00:00Z", subject: "UserA", action: "triggers", object: "CommandX" },
        { time: "2026-04-01T09:00:03Z", subject: "ModuleB", action: "requests", object: "ServiceC" },
        { time: "2026-04-01T09:00:04Z", subject: "ServiceC", action: "returns", stateValue: "error" },
        { time: "2026-04-01T09:00:05Z", subject: "ModuleB", action: "enters", stateValue: "retry" },
        { time: "2026-04-01T09:00:08Z", subject: "System", action: "raises", object: "AlertE" }
      ]
    });

    expect(memory.scene.sceneId).toBe("CompiledFlow");
    expect(memory.scene.objects.map((sceneObject) => sceneObject.id)).toEqual(
      expect.arrayContaining(["Ref#UserA", "Ref#CommandX", "Ref#ModuleB", "Ref#ServiceC", "Ref#System", "Ref#AlertE"])
    );
    expect(memory.scene.relations.length).toBeGreaterThanOrEqual(3);
    expect(memory.events).toHaveLength(5);
    expect(memory.events[2]?.stateChanges[0]?.nextValue).toBe("error");
  });

  it("parses text lines into event flow records and scene memory", () => {
    const text = [
      "09:00 UserA triggers CommandX",
      "09:00:03 ModuleB requests ServiceC",
      "09:00:04 ServiceC returns error",
      "09:00:05 ModuleB enters retry",
      "09:00:08 System raises AlertE"
    ].join("\n");

    const records = parseEventFlowTextToRecords({ text });
    expect(records).toHaveLength(5);
    expect(records[1]).toMatchObject({ subject: "ModuleB", action: "requests", object: "ServiceC" });

    const memory = compileSceneMemoryFromText({
      sceneId: "TextCompiledFlow",
      text
    });
    const engine = new SceneQueryEngine(memory.scene, memory.events);
    const searchResult = engine.query("ServiceC");
    const eventResult = engine.query("What happened to Ref#ModuleB?");

    expect(memory.scene.objects.map((sceneObject) => sceneObject.id)).toContain("Ref#ServiceC");
    expect(searchResult.hits[0]?.objectId).toBe("Ref#ServiceC");
    expect(eventResult.mode).toBe("EventLookup");
    expect(eventResult.matchedEvents?.length).toBeGreaterThan(0);
  });
});

