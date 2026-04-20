import { MemoryBankDefinitionSchema } from "./MemoryBankSchemas.js";

export const DefaultMemoryBankDefinitions = Object.freeze([
  {
    bankId: "life",
    title: "Life Archive",
    description: "Daily life facts, routines, logistics, environment, schedules, and stable personal context.",
    focusAreas: ["daily routines", "environment", "schedule context", "practical facts"],
    writeGuidance: [
      "Store stable real-world context, routines, recurring plans, and concrete situational facts.",
      "Prefer concise summaries plus concrete details that will matter later."
    ],
    retrievalGuidance: [
      "Use for everyday planning, practical context recall, and stable situational facts.",
      "Prefer this bank before broader cross-bank search when the request is plainly about life logistics."
    ],
    keywords: ["life", "daily", "routine", "schedule", "environment"],
    routingProfile: {
      aliases: ["life", "daily", "routine", "schedule", "logistics", "生活", "日常", "安排", "环境"],
      intent: {
        domains: ["daily life", "logistics", "schedule context", "practical facts", "生活安排", "现实环境"],
        subjects: ["routine", "home", "travel", "calendar", "environment", "日程", "地点", "现实信息"],
        scenarios: [
          "store or retrieve stable real world context",
          "capture routines, logistics, and schedule details for later planning",
          "look up practical life information from shared memory"
        ],
        operations: ["write", "retrieve"],
        stateScopes: ["memory"]
      },
      operationIntents: {
        write: {
          verbs: ["remember", "save", "store", "record", "记住", "保存", "记录"],
          scenarios: ["persist life logistics and recurring routines"]
        },
        retrieve: {
          verbs: ["search", "find", "recall", "lookup", "查找", "检索", "回忆"],
          scenarios: ["retrieve daily plans, schedules, and environmental context"]
        }
      }
    },
    kind: "default"
  },
  {
    bankId: "emotion",
    title: "Emotion Journal",
    description: "Emotional signals, reflections, relationship dynamics, mood shifts, and affective context.",
    focusAreas: ["mood", "emotion", "relationships", "reflection"],
    writeGuidance: [
      "Store emotional patterns, relationship signals, and reflective summaries rather than raw chatter.",
      "Capture why a feeling or reaction matters for future reasoning."
    ],
    retrievalGuidance: [
      "Use for affective context, relationship memory, and emotional continuity across sessions.",
      "Prefer this bank when the user asks about feelings, reactions, pressure, trust, or interpersonal dynamics."
    ],
    keywords: ["emotion", "feeling", "mood", "relationship", "reflection"],
    routingProfile: {
      aliases: ["emotion", "feeling", "mood", "relationship", "情绪", "情感", "感受", "关系"],
      intent: {
        domains: ["emotion", "relationship", "reflection", "affective context", "情绪", "情感"],
        subjects: ["mood", "reaction", "trust", "pressure", "feelings", "关系动态", "情绪变化"],
        scenarios: [
          "store or retrieve emotional continuity across sessions",
          "capture relationship signals and reflective summaries",
          "look up prior feelings, reactions, and interpersonal context"
        ],
        operations: ["write", "retrieve"],
        stateScopes: ["memory"]
      },
      operationIntents: {
        write: {
          verbs: ["remember", "save", "store", "reflect", "记住", "保存", "记录"],
          scenarios: ["persist emotional patterns and relationship signals"]
        },
        retrieve: {
          verbs: ["recall", "search", "find", "lookup", "回忆", "检索", "查询"],
          scenarios: ["retrieve mood history and relationship context"]
        }
      }
    },
    kind: "default"
  },
  {
    bankId: "learning",
    title: "Learning Knowledge",
    description: "Study notes, concepts, explanations, references, and reusable knowledge fragments.",
    focusAreas: ["concepts", "study notes", "references", "knowledge synthesis"],
    writeGuidance: [
      "Store durable concepts, distilled lessons, and reusable references.",
      "Prefer normalized terminology, entities, and tags for future retrieval."
    ],
    retrievalGuidance: [
      "Use for study recall, concept lookup, and knowledge synthesis.",
      "Prefer this bank when the request is about what was learned, explained, compared, or referenced."
    ],
    keywords: ["learning", "study", "knowledge", "concept", "reference"],
    routingProfile: {
      aliases: ["learning", "study", "knowledge", "concept", "reference", "学习", "知识", "概念", "笔记"],
      intent: {
        domains: ["learning", "study", "knowledge", "reference", "学习", "知识"],
        subjects: ["concept", "lesson", "explanation", "comparison", "notes", "知识点", "资料"],
        scenarios: [
          "store or retrieve reusable knowledge fragments",
          "capture study notes and distilled lessons",
          "look up what was learned, explained, or referenced before"
        ],
        operations: ["write", "retrieve"],
        stateScopes: ["memory"]
      },
      operationIntents: {
        write: {
          verbs: ["remember", "save", "store", "record", "summarize", "记住", "保存", "整理"],
          scenarios: ["persist concepts, references, and study notes"]
        },
        retrieve: {
          verbs: ["search", "find", "lookup", "recall", "检索", "查询", "回忆"],
          scenarios: ["retrieve learned concepts and reusable references"]
        }
      }
    },
    kind: "default"
  },
  {
    bankId: "project",
    title: "Project Framework",
    description: "Architecture decisions, framework protocols, refactor decisions, reusable project patterns, and roadmap notes.",
    focusAreas: ["architecture", "framework", "protocol", "decisions", "roadmap"],
    writeGuidance: [
      "Store decisions, tradeoffs, protocols, invariants, and reusable framework patterns.",
      "Capture the rationale behind technical structure, not just the conclusion."
    ],
    retrievalGuidance: [
      "Use for framework evolution, architecture recall, and project-specific protocol reasoning.",
      "Prefer this bank when the request is about system design, migration strategy, or reusable implementation policy."
    ],
    keywords: ["project", "framework", "architecture", "protocol", "roadmap"],
    routingProfile: {
      aliases: ["project", "framework", "architecture", "protocol", "roadmap", "项目", "框架", "架构", "协议", "重构"],
      intent: {
        domains: ["project framework", "architecture", "protocol", "system design", "主框架", "系统设计"],
        subjects: ["refactor", "migration", "tooling", "runtime", "decision", "roadmap", "重构路线", "工具调用"],
        scenarios: [
          "store or retrieve framework decisions and technical tradeoffs",
          "capture architecture protocols, migration plans, and reusable implementation policy",
          "look up project specific runtime structure and refactor rationale"
        ],
        operations: ["write", "retrieve"],
        stateScopes: ["memory"]
      },
      operationIntents: {
        write: {
          verbs: ["remember", "save", "store", "record", "persist", "记住", "保存", "写入"],
          scenarios: ["persist architecture decisions and framework protocols"]
        },
        retrieve: {
          verbs: ["search", "find", "lookup", "recall", "检索", "查询", "回忆"],
          scenarios: ["retrieve project architecture, migration strategy, and protocol details"]
        }
      }
    },
    kind: "default"
  },
  {
    bankId: "preference",
    title: "Preference Profile",
    description: "Stable user preferences, style constraints, workflow defaults, likes, dislikes, and operating rules.",
    focusAreas: ["preferences", "style", "constraints", "workflow defaults"],
    writeGuidance: [
      "Store durable preferences that should shape future behavior or output style.",
      "Prefer stable patterns over one-off reactions."
    ],
    retrievalGuidance: [
      "Use for style continuity, workflow alignment, and stable preference recall.",
      "Prefer this bank when the request concerns how the framework should behave or present information."
    ],
    keywords: ["preference", "style", "constraint", "workflow", "default"],
    routingProfile: {
      aliases: ["preference", "style", "constraint", "workflow", "default", "偏好", "风格", "约束", "习惯"],
      intent: {
        domains: ["preference", "style", "constraint", "workflow defaults", "偏好", "风格约束"],
        subjects: ["behavior", "presentation", "habit", "rule", "习惯", "输出风格"],
        scenarios: [
          "store or retrieve stable user preferences",
          "capture long lived style constraints and workflow defaults",
          "look up how the framework should behave or present information"
        ],
        operations: ["write", "retrieve"],
        stateScopes: ["memory"]
      },
      operationIntents: {
        write: {
          verbs: ["remember", "save", "store", "record", "记住", "保存", "记录"],
          scenarios: ["persist durable user preferences and constraints"]
        },
        retrieve: {
          verbs: ["search", "find", "lookup", "recall", "检索", "查询", "回忆"],
          scenarios: ["retrieve stable preferences and workflow defaults"]
        }
      }
    },
    kind: "default"
  }
].map((definition) => MemoryBankDefinitionSchema.parse(definition)));

export function getDefaultMemoryBankDefinitions() {
  return DefaultMemoryBankDefinitions.map((definition) => structuredClone(definition));
}

export function getDefaultMemoryBankDefinition(bankId) {
  return DefaultMemoryBankDefinitions.find((definition) => definition.bankId === bankId) ?? null;
}
