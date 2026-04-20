import {
  SceneDescribeObjectInputSchema,
  SceneDescribeObjectOutputSchema,
  SceneSelectEventsInputSchema,
  SceneSelectEventsOutputSchema,
  SceneSelectObjectsInputSchema,
  SceneSelectObjectsOutputSchema
} from "../SceneToolSchemas.js";
import { SceneToolGroups, withSceneToolGroup } from "../SceneToolGroups.js";

export function createSceneRetrievalTools(sceneMemoryService) {
  return [
    withSceneToolGroup(SceneToolGroups.retrieval, {
      name: "scene.select_objects",
      title: "Select Scene Objects",
      description: "Run structured object selection over the persisted scene memory using direct references, search text, offsets, points, or relation neighbors.",
      keywords: ["scene", "select", "objects", "search", "offset", "point"],
      runtimeIntent: {
        verbs: ["select", "find", "locate", "search", "query", "选择", "查找", "定位", "查询"],
        subjects: ["scene objects", "spatial relation", "offset lookup", "场景对象", "空间偏移"],
        scenarios: ["retrieve objects by reference, search text, offsets, points, or graph neighbors"],
        operations: ["retrieve", "search"]
      },
      inputSchema: SceneSelectObjectsInputSchema,
      outputsSchema: SceneSelectObjectsOutputSchema,
      modelGuidance: {
        whenToUse: [
          "Use when the user needs object lookup by reference, semantic search, offset, spatial point, or graph neighbors.",
          "Use instead of free-form natural-language scene querying."
        ],
        whenNotToUse: [
          "Do not use when the user needs event history. Use scene.select_events.",
          "Do not use when the user wants a full object profile. Use scene.describe_object."
        ],
        argumentNotes: {
          mode: "Choose one structured retrieval mode: reference, search, offset, point, or neighbors.",
          sceneId: "Optional scene id. Omit to use the active shared scene.",
          objectId: "Direct reference target for reference or neighbors mode.",
          query: "Semantic search text for search mode.",
          anchorRef: "Reference object id for offset mode.",
          direction: "Offset direction from the anchor object.",
          distance: "Offset distance from the anchor object.",
          x: "Point x coordinate for point mode.",
          y: "Point y coordinate for point mode.",
          rememberFocus: "Defaults to true. Keeps the best hit as the session focus object."
        }
      },
      requiredInputs: ["mode"],
      optionalInputs: [
        "sceneId",
        "objectId",
        "query",
        "anchorRef",
        "direction",
        "distance",
        "x",
        "y",
        "limit",
        "includeConnectors",
        "includeContainers",
        "rememberFocus"
      ],
      async execute(input, options = {}) {
        const outputs = await sceneMemoryService.selectObjects(input, {
          sessionId: options.sessionId
        });
        const hitSummary = outputs.hits.length > 0
          ? outputs.hits.map((hit) => hit.objectId).join(", ")
          : "no matches";
        return {
          summary: `Scene "${outputs.sceneId}" ${input.mode} selection returned ${outputs.hits.length} object(s): ${hitSummary}.`,
          outputs
        };
      }
    }),
    withSceneToolGroup(SceneToolGroups.retrieval, {
      name: "scene.select_events",
      title: "Select Scene Events",
      description: "Fetch event records from the persisted scene timeline, optionally scoped to a specific object.",
      keywords: ["scene", "events", "timeline", "history"],
      runtimeIntent: {
        verbs: ["select", "fetch", "find", "query", "选择", "查询", "获取"],
        subjects: ["scene events", "timeline history", "事件时间线", "历史记录"],
        scenarios: ["retrieve what happened in a scene or to a specific object"],
        operations: ["retrieve", "search"]
      },
      inputSchema: SceneSelectEventsInputSchema,
      outputsSchema: SceneSelectEventsOutputSchema,
      modelGuidance: {
        whenToUse: [
          "Use when the user asks what happened in the scene or what happened to a specific object."
        ],
        whenNotToUse: [
          "Do not use when the user needs object geometry or spatial retrieval."
        ],
        argumentNotes: {
          objectId: "Optional object id to scope the event lookup.",
          sceneId: "Optional scene id. Omit to use the active shared scene.",
          limit: "Maximum number of events to return."
        }
      },
      optionalInputs: ["sceneId", "objectId", "limit", "rememberFocus"],
      async execute(input, options = {}) {
        const outputs = await sceneMemoryService.selectEvents(input, {
          sessionId: options.sessionId
        });
        const scope = outputs.objectId ? ` for ${outputs.objectId}` : "";
        return {
          summary: `Fetched ${outputs.events.length} event(s) from scene "${outputs.sceneId}"${scope}.`,
          outputs
        };
      }
    }),
    withSceneToolGroup(SceneToolGroups.retrieval, {
      name: "scene.describe_object",
      title: "Describe Scene Object",
      description: "Return a structured profile for a scene object, including relations and recent events.",
      keywords: ["scene", "object", "describe", "relations", "events"],
      runtimeIntent: {
        verbs: ["describe", "inspect", "profile", "show", "描述", "查看", "详情"],
        subjects: ["scene object profile", "object relations", "scene object detail", "对象详情"],
        scenarios: ["inspect one object with its relations and recent events"],
        operations: ["retrieve", "inspect"]
      },
      inputSchema: SceneDescribeObjectInputSchema,
      outputsSchema: SceneDescribeObjectOutputSchema,
      modelGuidance: {
        whenToUse: [
          "Use when the user needs a full profile for one object instead of a broad search result list."
        ],
        whenNotToUse: [
          "Do not use when the task only needs a quick object search or offset lookup."
        ],
        argumentNotes: {
          objectId: "The object id to profile.",
          eventLimit: "Maximum number of related events to return.",
          rememberFocus: "Defaults to true so later scene tools can reuse this object as session focus."
        }
      },
      requiredInputs: ["objectId"],
      optionalInputs: ["sceneId", "eventLimit", "rememberFocus"],
      async execute(input, options = {}) {
        const outputs = await sceneMemoryService.describeObject(input, {
          sessionId: options.sessionId
        });
        return {
          summary: `Described object "${outputs.object.objectId}" in scene "${outputs.sceneId}".`,
          outputs
        };
      }
    })
  ];
}
