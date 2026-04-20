import { mergeRuntimeToolContracts } from "../../runtimeKernel/contracts/RuntimeToolContract.js";
import { mergeRuntimeIntentProfiles } from "../../runtimeKernel/contracts/RuntimeIntentProfile.js";

export const SceneToolGroups = Object.freeze({
  persistence: {
    groupId: "scene_persistence",
    groupTitle: "Scene Persistence",
    groupDescription: "Load, compile, persist, and update shared Spatial IR scenes.",
    groupOrder: 110,
    runtimeContract: {
      domain: "scene",
      category: "persistence",
      concurrency: "serialized",
      effects: {
        reads: ["scene_memory_catalog", "scene_session"],
        writes: ["scene_memory", "scene_session"]
      },
      outputs: {
        primaryContent: "structured_outputs"
      }
    },
    runtimeIntent: {
      labels: ["scene persistence"],
      verbs: ["create", "compile", "import", "store", "append", "load", "写入", "导入", "编译", "存储"],
      subjects: ["scene", "spatial ir", "scene memory", "空间场景", "Spatial IR"],
      domains: ["scene", "spatial", "scene memory"],
      scenarios: ["compile or persist structured scenes into shared spatial memory"],
      operations: ["write", "persist", "compile"],
      stateScopes: ["scene"]
    }
  },
  retrieval: {
    groupId: "scene_retrieval",
    groupTitle: "Scene Retrieval",
    groupDescription: "Structured spatial and timeline retrieval over persisted scene memory.",
    groupOrder: 120,
    runtimeContract: {
      domain: "scene",
      category: "retrieval",
      concurrency: "serialized",
      effects: {
        reads: ["scene_memory", "scene_session"],
        writes: ["scene_session"]
      },
      outputs: {
        primaryContent: "structured_outputs"
      }
    },
    runtimeIntent: {
      labels: ["scene retrieval"],
      verbs: ["select", "find", "locate", "query", "describe", "查找", "选择", "定位", "查询"],
      subjects: ["scene object", "scene event", "spatial relation", "场景对象", "场景事件", "空间关系"],
      domains: ["scene", "spatial retrieval"],
      scenarios: ["retrieve objects, events, and relations from persisted scene memory"],
      operations: ["retrieve", "search"],
      stateScopes: ["scene"]
    }
  },
  inspection: {
    groupId: "scene_inspection",
    groupTitle: "Scene Inspection And Export",
    groupDescription: "Inspect persisted scene state and project it into exportable forms.",
    groupOrder: 130,
    runtimeContract: {
      domain: "scene",
      category: "inspection",
      concurrency: "parallel_safe",
      effects: {
        reads: ["scene_memory", "scene_session"],
        writes: []
      },
      outputs: {
        primaryContent: "structured_outputs"
      }
    },
    runtimeIntent: {
      labels: ["scene inspection"],
      verbs: ["inspect", "render", "export", "summarize", "检查", "渲染", "导出", "概览"],
      subjects: ["scene stats", "scene export", "scene memory state", "场景统计", "场景导出"],
      domains: ["scene", "inspection", "export"],
      scenarios: ["inspect persisted scene state or project it into exportable output"],
      operations: ["inspect", "export"],
      stateScopes: ["scene"]
    }
  }
});

export function withSceneToolGroup(group, definition) {
  return {
    ...group,
    ...definition,
    runtimeContract: mergeRuntimeToolContracts(group.runtimeContract, definition.runtimeContract),
    runtimeIntent: mergeRuntimeIntentProfiles(group.runtimeIntent, definition.runtimeIntent)
  };
}
