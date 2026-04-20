import { mergeRuntimeToolContracts } from "../../runtimeKernel/contracts/RuntimeToolContract.js";
import { mergeRuntimeIntentProfiles } from "../../runtimeKernel/contracts/RuntimeIntentProfile.js";

export const MemoryToolGroups = Object.freeze({
  catalog: {
    groupId: "memory_catalog",
    groupTitle: "Memory Bank Catalog",
    groupDescription: "Structured catalog and routing metadata for fixed and custom memory banks.",
    groupOrder: 210,
    runtimeContract: {
      domain: "memory",
      category: "catalog",
      concurrency: "parallel_safe",
      effects: {
        reads: ["memory_bank_catalog", "memory_session"],
        writes: []
      },
      outputs: {
        primaryContent: "structured_outputs"
      }
    },
    runtimeIntent: {
      labels: ["memory bank catalog"],
      verbs: ["list", "catalog", "route", "classify", "define", "extend", "列出", "目录", "路由", "分类"],
      subjects: ["memory bank", "memory taxonomy", "memory library", "分类库", "记忆库"],
      domains: ["memory", "memory routing", "taxonomy"],
      scenarios: ["choose or define the correct memory bank before write or retrieval"],
      operations: ["catalog", "route", "define"],
      stateScopes: ["memory"]
    }
  },
  writing: {
    groupId: "memory_writing",
    groupTitle: "Memory Writing",
    groupDescription: "Write, update, and link structured entries inside memory banks.",
    groupOrder: 220,
    runtimeContract: {
      domain: "memory",
      category: "writing",
      concurrency: "serialized",
      effects: {
        reads: ["memory_bank", "memory_session"],
        writes: ["memory_bank", "memory_session"]
      },
      outputs: {
        primaryContent: "structured_outputs"
      }
    },
    runtimeIntent: {
      labels: ["memory writing"],
      verbs: ["write", "store", "save", "remember", "persist", "record", "link", "写入", "保存", "记住", "持久化"],
      subjects: ["memory entry", "memory bank", "structured memory", "记忆条目", "结构化记忆"],
      domains: ["memory", "persistent memory"],
      scenarios: ["persist durable structured information into shared memory"],
      operations: ["write", "persist"],
      stateScopes: ["memory"]
    }
  },
  retrieval: {
    groupId: "memory_retrieval",
    groupTitle: "Memory Retrieval",
    groupDescription: "Structured retrieval over classified memory banks without free-form memory parsing.",
    groupOrder: 230,
    runtimeContract: {
      domain: "memory",
      category: "retrieval",
      concurrency: "serialized",
      effects: {
        reads: ["memory_bank", "memory_session"],
        writes: ["memory_session"]
      },
      outputs: {
        primaryContent: "structured_outputs"
      }
    },
    runtimeIntent: {
      labels: ["memory retrieval"],
      verbs: ["retrieve", "search", "read", "recall", "lookup", "find", "检索", "查询", "读取", "回忆"],
      subjects: ["memory entry", "memory bank", "history", "记忆条目", "记忆历史"],
      domains: ["memory", "retrieval"],
      scenarios: ["retrieve durable context from shared memory banks"],
      operations: ["retrieve", "search"],
      stateScopes: ["memory"]
    }
  },
  inspection: {
    groupId: "memory_inspection",
    groupTitle: "Memory Inspection",
    groupDescription: "Inspect bank-level statistics and global memory-bank state.",
    groupOrder: 240,
    runtimeContract: {
      domain: "memory",
      category: "inspection",
      concurrency: "parallel_safe",
      effects: {
        reads: ["memory_bank", "memory_session"],
        writes: []
      },
      outputs: {
        primaryContent: "structured_outputs"
      }
    },
    runtimeIntent: {
      labels: ["memory inspection"],
      verbs: ["inspect", "summarize", "count", "stats", "检查", "统计", "概览"],
      subjects: ["memory bank stats", "global memory state", "记忆状态", "统计信息"],
      domains: ["memory", "inspection"],
      scenarios: ["inspect memory health, counts, and bank level state"],
      operations: ["inspect"],
      stateScopes: ["memory"]
    }
  }
});

export function withMemoryToolGroup(group, definition) {
  return {
    ...group,
    ...definition,
    runtimeContract: mergeRuntimeToolContracts(group.runtimeContract, definition.runtimeContract),
    runtimeIntent: mergeRuntimeIntentProfiles(group.runtimeIntent, definition.runtimeIntent)
  };
}
