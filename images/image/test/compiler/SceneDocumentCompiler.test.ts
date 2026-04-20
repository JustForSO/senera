import { describe, expect, it } from "vitest";

import { compileSceneMemoryFromDocument } from "@/compiler/SceneDocumentCompiler";

describe("SceneDocumentCompiler", () => {
  it("compiles a user-defined JSON document into scene memory", () => {
    const memory = compileSceneMemoryFromDocument({
      documentId: "CaseBoard",
      viewport: {
        width: 640,
        height: 360,
        viewBox: { x: 0, y: 0, width: 640, height: 360 }
      },
      metadata: {
        source: "user-json"
      },
      runtime: {
        search: {
          defaultLimit: 7
        },
        spatial: {
          defaultOffsetDistance: 64
        },
        events: {
          objectLimit: 9
        }
      },
      nodes: [
        {
          id: "Ref#Alice",
          label: "Alice",
          role: "Person",
          geometry: { kind: "Rect", x: 60, y: 80, width: 120, height: 64 },
          render: {
            cornerRadius: 12
          },
          behavior: {
            searchableText: ["detective", "witness"]
          },
          metadata: { team: "blue" }
        },
        {
          id: "Ref#Bob",
          label: "Bob",
          role: "Person",
          geometry: { kind: "Rect", x: 320, y: 80, width: 120, height: 64 }
        }
      ],
      links: [
        {
          id: "Relation#AliceKnowsBob",
          type: "knows",
          sourceId: "Ref#Alice",
          targetId: "Ref#Bob",
          visual: {
            id: "Ref#AliceBobLink",
            role: "Connector",
            geometry: { kind: "Line", x1: 180, y1: 112, x2: 320, y2: 112 },
            render: {
              zIndex: 10,
              label: {
                visibility: "Hidden"
              }
            },
            behavior: {
              traits: ["connector"],
              searchable: false
            }
          }
        }
      ],
      events: [
        {
          id: "Event#Meeting",
          type: "Meeting",
          time: "2026-04-03T08:00:00Z",
          title: "Alice met Bob",
          targetIds: ["Ref#Alice", "Ref#Bob"],
          summary: "Alice and Bob appeared in the same scene."
        }
      ]
    });

    expect(memory.scene.metadata).toMatchObject({ source: "user-json" });
    expect(memory.scene.runtime).toMatchObject({
      search: { defaultLimit: 7 },
      spatial: { defaultOffsetDistance: 64 },
      events: { objectLimit: 9 }
    });
    expect(memory.scene.objects.map((sceneObject) => sceneObject.id)).toEqual(
      expect.arrayContaining(["Ref#Alice", "Ref#Bob", "Ref#AliceBobLink"])
    );
    expect(memory.scene.objects.find((sceneObject) => sceneObject.id === "Ref#Alice")).toMatchObject({
      render: { cornerRadius: 12 },
      behavior: { searchableText: ["detective", "witness"] }
    });
    expect(memory.scene.objects.find((sceneObject) => sceneObject.id === "Ref#AliceBobLink")).toMatchObject({
      render: { zIndex: 10, label: { visibility: "Hidden" } },
      behavior: { traits: ["connector"], searchable: false }
    });
    expect(memory.scene.relations[0]).toMatchObject({ type: "knows", subjectId: "Ref#Alice", objectId: "Ref#Bob" });
    expect(memory.events[0]).toMatchObject({
      id: "Event#Meeting",
      title: "Alice met Bob",
      targetId: "Ref#Alice",
      targetIds: ["Ref#Alice", "Ref#Bob"]
    });
  });
});
