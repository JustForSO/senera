import { describe, expect, it } from "vitest";

import { compileSceneMemoryFromDocument } from "@/compiler/SceneDocumentCompiler";
import { buildDemoSceneMemory } from "@/demo/SceneData";
import { SceneRuntimeIndex } from "@/runtime/SceneRuntimeIndex";

describe("SceneRuntimeIndex", () => {
  it("indexes user-provided objects, relations and events at runtime", () => {
    const runtimeIndex = new SceneRuntimeIndex(buildDemoSceneMemory());

    expect(runtimeIndex.searchObjects("power switch")[0]?.objectId).toBe("Ref#Power");
    expect(runtimeIndex.getNeighborIds("Ref#Power")).toContain("Ref#Fuse");
    expect(runtimeIndex.getEventsForObject("Ref#Power")[0]?.id).toBe("Event#PowerToggle");
    expect(runtimeIndex.getStats()).toMatchObject({
      objectCount: 10,
      relationCount: 4,
      eventCount: 4
    });
  });

  it("resolves runtime config and connector traits from user JSON", () => {
    const runtimeIndex = new SceneRuntimeIndex(
      compileSceneMemoryFromDocument({
        documentId: "RuntimeScene",
        viewport: {
          width: 240,
          height: 160
        },
        runtime: {
          search: {
            defaultLimit: 2
          },
          spatial: {
            defaultOffsetDistance: 64,
            minCellSize: 32,
            maxCellSize: 32
          },
          events: {
            objectLimit: 3,
            sceneLimit: 6
          }
        },
        nodes: [
          {
            id: "Ref#Bridge",
            label: "Bridge",
            role: "Module",
            geometry: { kind: "Rect", x: 80, y: 40, width: 56, height: 24 },
            behavior: {
              traits: ["connector"]
            }
          },
          {
            id: "Ref#Target",
            label: "Target",
            role: "Module",
            geometry: { kind: "Rect", x: 160, y: 40, width: 48, height: 24 }
          }
        ],
        events: []
      })
    );

    expect(runtimeIndex.profile.search.defaultLimit).toBe(2);
    expect(runtimeIndex.getQueryCompileOptions().defaultOffsetDistance).toBe(64);
    expect(runtimeIndex.findObjectsContainingPoint({ x: 96, y: 52 })).toEqual([]);
    expect(runtimeIndex.findObjectsContainingPoint({ x: 96, y: 52 }, { includeConnectors: true }).map((sceneObject) => sceneObject.id)).toEqual([
      "Ref#Bridge"
    ]);
  });
});
