import {
  SceneGetStatsInputSchema,
  SceneGetStatsOutputSchema,
  SceneRenderSvgInputSchema,
  SceneRenderSvgOutputSchema
} from "../SceneToolSchemas.js";
import { SceneToolGroups, withSceneToolGroup } from "../SceneToolGroups.js";

export function createSceneInspectionTools(sceneMemoryService) {
  return [
    withSceneToolGroup(SceneToolGroups.inspection, {
      name: "scene.get_stats",
      title: "Get Scene Stats",
      description: "Return persisted scene-memory statistics for the active scene or a named scene.",
      keywords: ["scene", "stats", "summary", "memory"],
      runtimeIntent: {
        verbs: ["inspect", "summarize", "count", "stats", "统计", "概览"],
        subjects: ["scene stats", "scene memory state", "场景统计"],
        scenarios: ["inspect scene bounds, counts, and whether a scene is loaded"],
        operations: ["inspect"]
      },
      inputSchema: SceneGetStatsInputSchema,
      outputsSchema: SceneGetStatsOutputSchema,
      modelGuidance: {
        whenToUse: [
          "Use when you need counts, timeline bounds, or confirmation that a scene is loaded."
        ],
        whenNotToUse: [
          "Do not use when the task needs the actual objects or events."
        ],
        argumentNotes: {
          sceneId: "Optional scene id. Omit to inspect the active shared scene."
        }
      },
      optionalInputs: ["sceneId"],
      async execute(input, options = {}) {
        const outputs = await sceneMemoryService.getStats(input, {
          sessionId: options.sessionId
        });
        const sceneId = outputs.sceneId ?? outputs.session.activeSceneId ?? "none";
        return {
          summary: `Reported shared-memory stats for scene "${sceneId}".`,
          outputs
        };
      }
    }),
    withSceneToolGroup(SceneToolGroups.inspection, {
      name: "scene.render_svg",
      title: "Render Scene SVG",
      description: "Render a persisted Spatial IR scene back into SVG text without leaving shared memory.",
      keywords: ["scene", "svg", "render", "export"],
      runtimeIntent: {
        verbs: ["render", "export", "project", "convert", "渲染", "导出", "转换"],
        subjects: ["scene svg", "scene export", "SVG 输出"],
        scenarios: ["project a persisted scene back into svg text"],
        operations: ["export", "render"]
      },
      runtimeContract: {
        outputs: {
          primaryContent: "svg_text"
        }
      },
      inputSchema: SceneRenderSvgInputSchema,
      outputsSchema: SceneRenderSvgOutputSchema,
      modelGuidance: {
        whenToUse: [
          "Use when the user needs an SVG projection of the persisted scene."
        ],
        whenNotToUse: [
          "Do not use when the user only needs scene metadata or object/event retrieval."
        ],
        argumentNotes: {
          sceneId: "Optional scene id. Omit to render the active shared scene."
        }
      },
      optionalInputs: ["sceneId"],
      async execute(input, options = {}) {
        const outputs = await sceneMemoryService.renderSceneSvg(input, {
          sessionId: options.sessionId
        });
        return {
          summary: `Rendered scene "${outputs.sceneId}" to SVG text.`,
          outputs
        };
      }
    })
  ];
}
