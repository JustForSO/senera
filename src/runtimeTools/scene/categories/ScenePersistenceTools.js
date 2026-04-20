import {
  SceneAppendEventsInputSchema,
  SceneAppendEventsOutputSchema,
  SceneCreateFromDocumentInputSchema,
  SceneCreateFromDocumentOutputSchema,
  SceneCreateFromEventFlowInputSchema,
  SceneCreateFromEventFlowOutputSchema,
  SceneImportSvgInputSchema,
  SceneImportSvgOutputSchema,
  SceneListScenesInputSchema,
  SceneListScenesOutputSchema
} from "../SceneToolSchemas.js";
import { SceneToolGroups, withSceneToolGroup } from "../SceneToolGroups.js";

export function createScenePersistenceTools(sceneMemoryService) {
  return [
    withSceneToolGroup(SceneToolGroups.persistence, {
      name: "scene.list_scenes",
      title: "List Shared Scenes",
      description: "List scenes currently persisted in shared structured memory and show which scene is active.",
      keywords: ["scene", "memory", "session", "active", "list"],
      runtimeIntent: {
        verbs: ["list", "show", "discover", "列出", "查看"],
        subjects: ["shared scenes", "active scene", "共享场景", "活动场景"],
        scenarios: ["discover which scenes are already persisted in shared memory"],
        operations: ["catalog", "inspect"]
      },
      runtimeContract: {
        category: "catalog",
        concurrency: "parallel_safe",
        effects: {
          reads: ["scene_memory_catalog", "scene_session"],
          writes: []
        }
      },
      inputSchema: SceneListScenesInputSchema,
      outputsSchema: SceneListScenesOutputSchema,
      modelGuidance: {
        whenToUse: [
          "Use when the user asks what scenes are already loaded or which scene is currently active.",
          "Use before scene retrieval when you need to discover the persisted scene ids."
        ],
        whenNotToUse: [
          "Do not use when the user already named the scene and you can query it directly."
        ],
        argumentNotes: {
          sessionId: "Optional session id. Omit to use the default shared session."
        }
      },
      optionalInputs: ["sessionId"],
      async execute(input, options = {}) {
        const outputs = await sceneMemoryService.listScenes({
          sessionId: input.sessionId ?? options.sessionId
        });
        const activeSceneId = outputs.session.activeSceneId ?? "none";
        return {
          summary: `Shared structured memory knows ${outputs.scenes.length} scene(s). Active scene: ${activeSceneId}.`,
          outputs
        };
      }
    }),
    withSceneToolGroup(SceneToolGroups.persistence, {
      name: "scene.create_from_document",
      title: "Store Scene Document",
      description: "Compile a structured scene document into Spatial IR, persist it into shared memory, and optionally activate it.",
      keywords: ["scene", "document", "compile", "store", "spatial"],
      runtimeIntent: {
        verbs: ["create", "compile", "store", "load", "persist", "编译", "写入", "加载"],
        subjects: ["scene document", "spatial ir", "scene memory", "场景文档", "Spatial IR"],
        scenarios: ["compile a structured scene document into persisted shared scene memory"],
        operations: ["write", "compile", "persist"]
      },
      inputSchema: SceneCreateFromDocumentInputSchema,
      outputsSchema: SceneCreateFromDocumentOutputSchema,
      modelGuidance: {
        whenToUse: [
          "Use when the user provides a full structured scene document and wants it loaded into shared scene memory.",
          "Use when a later retrieval step should operate on a deterministic spatial scene instead of free text."
        ],
        whenNotToUse: [
          "Do not use for SVG text. Use scene.import_svg instead."
        ],
        argumentNotes: {
          document: "Full scene document payload with viewport, nodes, links, and optional events.",
          activate: "Defaults to true. Keep true when later scene.* calls should use this scene as the active one.",
          snapshot: "When true, persist a timestamped snapshot under .memory/snapshots.",
          focusObjectId: "Optional initial focus object id for the shared session."
        }
      },
      requiredInputs: ["document"],
      optionalInputs: ["activate", "snapshot", "focusObjectId"],
      async execute(input, options = {}) {
        const outputs = await sceneMemoryService.createSceneFromDocument(input, {
          sessionId: options.sessionId
        });
        return {
          summary: `Stored scene "${outputs.sceneId}" from a structured document in shared memory.`,
          outputs
        };
      }
    }),
    withSceneToolGroup(SceneToolGroups.persistence, {
      name: "scene.create_from_event_flow",
      title: "Compile Event Flow Scene",
      description: "Compile structured event-flow records into a spatial scene, persist it, and optionally activate it.",
      keywords: ["scene", "event flow", "timeline", "compile", "store"],
      runtimeIntent: {
        verbs: ["compile", "create", "store", "persist", "编译", "创建", "写入"],
        subjects: ["event flow", "timeline scene", "事件流", "时间线场景"],
        scenarios: ["turn structured event-flow records into a reusable persisted scene graph"],
        operations: ["write", "compile", "persist"]
      },
      inputSchema: SceneCreateFromEventFlowInputSchema,
      outputsSchema: SceneCreateFromEventFlowOutputSchema,
      modelGuidance: {
        whenToUse: [
          "Use when the source data is a timeline or event-flow record set that should become a reusable scene graph.",
          "Use when the user wants a structured event topology rather than a hand-authored scene document."
        ],
        whenNotToUse: [
          "Do not use when the scene is already persisted and only needs new events appended."
        ],
        argumentNotes: {
          sceneId: "Optional scene id for the compiled event-flow scene.",
          records: "Structured event-flow records with action and entity fields.",
          viewport: "Optional viewport override for the synthesized scene.",
          activate: "Defaults to true for follow-up shared-memory queries."
        }
      },
      requiredInputs: ["records"],
      optionalInputs: ["sceneId", "viewport", "activate", "snapshot", "focusObjectId"],
      async execute(input, options = {}) {
        const outputs = await sceneMemoryService.createSceneFromEventFlow(input, {
          sessionId: options.sessionId
        });
        return {
          summary: `Compiled and stored event-flow scene "${outputs.sceneId}" in shared memory.`,
          outputs
        };
      }
    }),
    withSceneToolGroup(SceneToolGroups.persistence, {
      name: "scene.import_svg",
      title: "Import SVG Scene",
      description: "Import raw SVG into Spatial IR, persist the resulting scene in shared memory, and optionally activate it.",
      keywords: ["scene", "svg", "import", "store", "spatial"],
      runtimeIntent: {
        verbs: ["import", "convert", "store", "persist", "导入", "转换", "写入"],
        subjects: ["svg", "scene import", "svg scene", "SVG 场景"],
        scenarios: ["convert raw svg markup into persisted scene memory"],
        operations: ["write", "import", "persist"]
      },
      runtimeContract: {
        outputs: {
          primaryContent: "scene_memory_reference"
        }
      },
      inputSchema: SceneImportSvgInputSchema,
      outputsSchema: SceneImportSvgOutputSchema,
      modelGuidance: {
        whenToUse: [
          "Use when the user provides raw SVG markup and wants it transformed into a structured spatial scene."
        ],
        whenNotToUse: [
          "Do not use when the user already provides the structured scene document."
        ],
        argumentNotes: {
          svgText: "Raw SVG markup to import.",
          sceneId: "Optional persisted scene id. Omit to use ImportedScene.",
          activate: "Defaults to true so later scene.* tools can use the imported scene immediately."
        }
      },
      requiredInputs: ["svgText"],
      optionalInputs: ["sceneId", "activate", "snapshot", "focusObjectId"],
      async execute(input, options = {}) {
        const outputs = await sceneMemoryService.importSceneFromSvgText(input, {
          sessionId: options.sessionId
        });
        return {
          summary: `Imported SVG and stored scene "${outputs.sceneId}" in shared memory.`,
          outputs
        };
      }
    }),
    withSceneToolGroup(SceneToolGroups.persistence, {
      name: "scene.append_events",
      title: "Append Scene Events",
      description: "Append or replace structured events for an existing persisted scene without rebuilding the scene objects.",
      keywords: ["scene", "events", "append", "timeline", "memory"],
      runtimeIntent: {
        verbs: ["append", "update", "replace", "add", "追加", "更新"],
        subjects: ["scene events", "timeline updates", "场景事件", "时间线更新"],
        scenarios: ["update the event timeline of an already persisted scene"],
        operations: ["write", "update"]
      },
      inputSchema: SceneAppendEventsInputSchema,
      outputsSchema: SceneAppendEventsOutputSchema,
      modelGuidance: {
        whenToUse: [
          "Use when the scene graph already exists and only the event timeline needs to be updated."
        ],
        whenNotToUse: [
          "Do not use when event records should synthesize a brand-new scene. Use scene.create_from_event_flow instead."
        ],
        argumentNotes: {
          sceneId: "Optional scene id. Omit to use the active shared scene.",
          events: "Structured event records that reference existing scene object ids."
        }
      },
      requiredInputs: ["events"],
      optionalInputs: ["sceneId", "activate", "snapshot", "focusObjectId"],
      async execute(input, options = {}) {
        const outputs = await sceneMemoryService.appendEvents(input, {
          sessionId: options.sessionId
        });
        return {
          summary: `Updated scene "${outputs.sceneId}" with ${outputs.appendedCount} appended event(s) and ${outputs.replacedCount} replaced event(s).`,
          outputs
        };
      }
    })
  ];
}
