import { readFileSync } from "node:fs";
import { join } from "node:path";

import { parse as parseYaml } from "yaml";
import { z } from "zod";

import {
  DEFAULT_PROMPTS_DIR,
  DEFAULT_PROMPT_STRICT_VARIABLES
} from "../prompts/PromptConstants.js";
import {
  getDefaultOpenAIConfig,
  OPENAI_DEFAULT_BASE_URL,
  OPENAI_DEFAULT_MAX_OUTPUT_TOKENS,
  OPENAI_DEFAULT_MODEL,
  OPENAI_DEFAULT_TEMPERATURE
} from "../aiRuntime/OpenAIConfig.js";
import { mcpRuntimeConfigSchema } from "../mcp/config/McpRuntimeConfig.js";
import { DEFAULT_TIME_ZONE } from "./DateTime.js";
import { DEFAULT_OUTPUT_RUNTIME } from "./OutputRuntime.js";
import {
  DEFAULT_RUNTIME_DECISION_STAGE_CATALOG,
  DEFAULT_RUNTIME_DECISION_STAGE_DEFINITIONS,
} from "./XmlRuntimeDefaults.js";
import { RUNTIME_DECISION_OUTPUT_KINDS } from "../runtimeKernel/contracts/RuntimeDecisionMode.js";

const openaiChatConfigSchema = z.object({
  apiKey: z.string().default(""),
  baseURL: z.string().url().default(OPENAI_DEFAULT_BASE_URL),
  model: z.string().min(1).default(OPENAI_DEFAULT_MODEL),
  temperature: z.coerce.number().min(0).max(2).default(OPENAI_DEFAULT_TEMPERATURE),
  maxOutputTokens: z.coerce.number().int().default(OPENAI_DEFAULT_MAX_OUTPUT_TOKENS)
}).default({});

const executionStrategyResolverSchema = z.object({
  type: z.enum(["model_subagent", "disabled"]).default("model_subagent"),
  llm: openaiChatConfigSchema.default({}),
  model: z.string().min(1).optional(),
  temperature: z.coerce.number().min(0).max(2).optional(),
  maxOutputTokens: z.coerce.number().int().optional(),
  maxRepairAttempts: z.coerce.number().int().min(0).default(1),
  systemPrompt: z.object({
    identity: z.array(z.string().min(1)).default([]),
    decisionPolicy: z.array(z.string().min(1)).default([])
  }).default({})
});

const turnDirectiveResolverSchema = z.object({
  type: z.enum(["model_subagent", "disabled"]).default("disabled"),
  llm: openaiChatConfigSchema.default({}),
  model: z.string().min(1).optional(),
  temperature: z.coerce.number().min(0).max(2).optional(),
  maxOutputTokens: z.coerce.number().int().optional(),
  maxRepairAttempts: z.coerce.number().int().min(0).default(1),
  systemPrompt: z.object({
    identity: z.array(z.string().min(1)).default([]),
    decisionPolicy: z.array(z.string().min(1)).default([])
  }).default({})
});

const decisionStageDefinitionSchema = z.object({
  allowedKinds: z.array(z.enum(RUNTIME_DECISION_OUTPUT_KINDS)).min(1).default(["answer"]),
  instructions: z.array(z.string().min(1)).default([]),
  xml: z.object({
    requireSingleRoot: z.coerce.boolean().default(true),
    allowMixedText: z.coerce.boolean().default(false)
  }).default({}),
  transitions: z.object({
    afterPlanStage: z.string().min(1).nullable().default(null),
    afterToolResultsStage: z.string().min(1).nullable().default(null)
  }).default({})
});

const decisionModeDefinitionSchema = z.object({
  label: z.string().min(1).optional(),
  protocol: z.object({
    kind: z.literal("xml").optional(),
    xmlRootName: z.string().min(1).nullable().optional()
  }).default({}),
  stagePromptHints: z.object({
    allowed: z.string().min(1).optional(),
    disallowed: z.string().min(1).optional()
  }).default({})
});

const planPrefillAgentSchema = z.object({
  enabled: z.coerce.boolean().default(false),
  llm: openaiChatConfigSchema.default({}),
  model: z.string().min(1).optional(),
  temperature: z.coerce.number().min(0).max(2).optional(),
  maxOutputTokens: z.coerce.number().int().optional(),
  maxRepairAttempts: z.coerce.number().int().min(0).default(1),
  systemPrompt: z.object({
    identity: z.array(z.string().min(1)).default([]),
    decisionPolicy: z.array(z.string().min(1)).default([])
  }).default({})
});

const executionStrategyWorkflowSchema = z.object({
  planPrefill: planPrefillAgentSchema.default({})
});

const contextPlanningSchema = z.object({
  toolExposure: z.object({
    maxCandidateToolCount: z.coerce.number().int().positive().default(10),
    maxCandidateSkillTokens: z.coerce.number().int().positive().default(1400),
    maxRenderedToolCount: z.coerce.number().int().positive().default(8)
  }).default({}),
  memoryRouting: z.object({
    maxRenderedBankCount: z.coerce.number().int().positive().default(5)
  }).default({})
}).default({});

const xmlRuntimeConfigSchema = z.object({
  maxToolRounds: z.coerce.number().int().positive().default(4),
  maxPlanRounds: z.coerce.number().int().min(0).default(1),
  maxRepairAttempts: z.coerce.number().int().min(0).default(2),
  turnDirective: turnDirectiveResolverSchema.default({}),
  parallelToolCalls: z.object({
    enabled: z.coerce.boolean().default(true)
  }).default({}),
  toolSearch: z.object({
    engine: z.literal("v1").default("v1"),
    v1: z.object({
      candidates: z.object({
        maxCandidates: z.coerce.number().int().positive().default(60),
        maxRerankCandidates: z.coerce.number().int().positive().default(24)
      }).default({}),
      embeddings: z.object({
        enabled: z.coerce.boolean().default(false),
        apiKey: z.string().default(""),
        baseURL: z.string().url().default(OPENAI_DEFAULT_BASE_URL),
        model: z.string().min(1).default("text-embedding-3-small"),
        batchSize: z.coerce.number().int().positive().default(32),
        timeoutMs: z.coerce.number().int().min(1).optional(),
        maxRetries: z.coerce.number().int().min(0).optional(),
        headers: z.record(z.string().min(1), z.string().min(1)).optional(),
        cache: z.object({
          enabled: z.coerce.boolean().default(true)
        }).default({})
      }).default({}),
      rerank: z.object({
        enabled: z.coerce.boolean().default(false),
        apiKey: z.string().default(""),
        baseURL: z.string().url().default(OPENAI_DEFAULT_BASE_URL),
        model: z.string().min(1).default("rerank-1"),
        path: z.string().min(1).default("/rerank"),
        maxDocuments: z.coerce.number().int().positive().default(24),
        timeoutMs: z.coerce.number().int().min(1).optional(),
        maxRetries: z.coerce.number().int().min(0).optional(),
        headers: z.record(z.string().min(1), z.string().min(1)).optional()
      }).default({}),
    }).default({})
  }).default({}),
  progressiveDisclosure: z.object({
    enabled: z.coerce.boolean().default(true),
    mode: z.enum(["full", "prioritized", "search_only"]).default("search_only"),
    maxVisibleTools: z.coerce.number().int().positive().default(8),
    alwaysVisibleTools: z.array(z.string().min(1)).default([]),
    visibleToolsContext: z.object({
      enabled: z.coerce.boolean().default(true),
      maxTools: z.coerce.number().int().positive().optional(),
      maxSkillTokens: z.coerce.number().int().positive().optional()
    }).default({}),
    searchTool: z.object({
      enabled: z.coerce.boolean().default(true),
      name: z.string().min(1).default("runtime.search_tools"),
      maxResults: z.coerce.number().int().positive().default(6)
    }).default({})
  }).default({}),
  contextPlanning: contextPlanningSchema.default({}),
  decisionModes: z.object({
    definitions: z.record(z.enum(RUNTIME_DECISION_OUTPUT_KINDS), decisionModeDefinitionSchema).default({})
  }).default({}),
  decisionStages: z.object({
    initialStage: z.string().min(1).default(DEFAULT_RUNTIME_DECISION_STAGE_CATALOG.initialStage),
    definitions: z.record(decisionStageDefinitionSchema).default(DEFAULT_RUNTIME_DECISION_STAGE_DEFINITIONS)
  }).default({}),
  followUp: z.object({
    toolInstructions: z.array(z.string().min(1)).default([]),
    planInstructions: z.array(z.string().min(1)).default([])
  }).default({}),
  systemPrompt: z.object({
    identity: z.array(z.string().min(1)).default([]),
    decisionPolicy: z.array(z.string().min(1)).default([])
  }).default({}),
  executionStrategy: z.object({
    resolver: executionStrategyResolverSchema.default({}),
    workflow: executionStrategyWorkflowSchema.default({})
  }).default({})
});

const runtimeConfigSchema = z.object({
  timeZone: z.string().min(1).default(DEFAULT_TIME_ZONE),
  outputs: z.object({
    dir: z.string().min(1).default(DEFAULT_OUTPUT_RUNTIME.outputsDir)
  }).default({}),
  memory: z.object({
    dir: z.string().min(1).default(".memory"),
    defaultSessionId: z.string().min(1).default("default"),
    snapshots: z.coerce.boolean().default(true),
    search: z.object({
      engine: z.literal("v1").default("v1"),
      v1: z.object({
        candidates: z.object({
          maxCandidates: z.coerce.number().int().positive().default(60),
          maxRerankCandidates: z.coerce.number().int().positive().default(24)
        }).default({}),
        embeddings: z.object({
          enabled: z.coerce.boolean().default(false),
          apiKey: z.string().default(""),
          baseURL: z.string().url().default(OPENAI_DEFAULT_BASE_URL),
          model: z.string().min(1).default("text-embedding-3-small"),
          batchSize: z.coerce.number().int().positive().default(32),
          timeoutMs: z.coerce.number().int().min(1).optional(),
          maxRetries: z.coerce.number().int().min(0).optional(),
          headers: z.record(z.string().min(1), z.string().min(1)).optional(),
          cache: z.object({
            enabled: z.coerce.boolean().default(true)
          }).default({})
        }).default({}),
        rerank: z.object({
          enabled: z.coerce.boolean().default(false),
          apiKey: z.string().default(""),
          baseURL: z.string().url().default(OPENAI_DEFAULT_BASE_URL),
          model: z.string().min(1).default("rerank-1"),
          path: z.string().min(1).default("/rerank"),
          maxDocuments: z.coerce.number().int().positive().default(24),
          timeoutMs: z.coerce.number().int().min(1).optional(),
          maxRetries: z.coerce.number().int().min(0).optional(),
          headers: z.record(z.string().min(1), z.string().min(1)).optional()
        }).default({})
      }).default({})
    }).default({})
  }).default({}),
  prompts: z.object({
    dir: z.string().min(1).default(DEFAULT_PROMPTS_DIR),
    strictVariables: z.coerce.boolean().default(DEFAULT_PROMPT_STRICT_VARIABLES)
  }).default({}),
  server: z.object({
    host: z.string().min(1).default(DEFAULT_OUTPUT_RUNTIME.serverHost),
    port: z.coerce.number().int().min(0).max(65535).default(DEFAULT_OUTPUT_RUNTIME.serverPort),
    routePath: z.string().min(1).default(DEFAULT_OUTPUT_RUNTIME.artifactRoutePath)
  }).default({}),
  openai: openaiChatConfigSchema.default({}),
  xmlRuntime: xmlRuntimeConfigSchema.default({}),
  mcp: mcpRuntimeConfigSchema.default({})
});

export function loadRuntimeConfig(projectRoot) {
  const configPath = join(projectRoot, "config.yaml");

  try {
    const parsed = parseYaml(readFileSync(configPath, "utf8")) ?? {};
    const config = runtimeConfigSchema.parse(parsed);
    return {
      timeZone: config.timeZone,
      outputsDir: config.outputs.dir,
      memory: {
        dir: config.memory.dir,
        defaultSessionId: config.memory.defaultSessionId,
        snapshots: config.memory.snapshots,
        search: config.memory.search
      },
      prompts: {
        dir: config.prompts.dir,
        strictVariables: config.prompts.strictVariables
      },
      server: {
        host: config.server.host,
        port: config.server.port,
        routePath: config.server.routePath
      },
      openai: {
        apiKey: config.openai.apiKey,
        baseURL: config.openai.baseURL,
        model: config.openai.model,
        temperature: config.openai.temperature,
        maxOutputTokens: config.openai.maxOutputTokens
      },
      xmlRuntime: config.xmlRuntime,
      mcp: config.mcp
    };
  } catch (error) {
    if (isMissingConfigError(error)) {
      return getDefaultRuntimeConfig();
    }
    throw error;
  }
}

export function getDefaultRuntimeConfig() {
  return {
    timeZone: DEFAULT_TIME_ZONE,
    outputsDir: DEFAULT_OUTPUT_RUNTIME.outputsDir,
    memory: {
      dir: ".memory",
      defaultSessionId: "default",
      snapshots: true,
      search: runtimeConfigSchema.shape.memory.parse({}).search
    },
    prompts: {
      dir: DEFAULT_PROMPTS_DIR,
      strictVariables: DEFAULT_PROMPT_STRICT_VARIABLES
    },
    server: {
      host: DEFAULT_OUTPUT_RUNTIME.serverHost,
      port: DEFAULT_OUTPUT_RUNTIME.serverPort,
      routePath: DEFAULT_OUTPUT_RUNTIME.artifactRoutePath
    },
    openai: getDefaultOpenAIConfig(),
    xmlRuntime: xmlRuntimeConfigSchema.parse({}),
    mcp: mcpRuntimeConfigSchema.parse({})
  };
}

function isMissingConfigError(error) {
  return !!error && typeof error === "object" && error.code === "ENOENT";
}
