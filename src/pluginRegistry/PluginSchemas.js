import { z } from "zod";

import { DEFAULT_TIME_ZONE } from "../shared/DateTime.js";
import { RuntimeIntentProfileSchema } from "../shared/RuntimeIntentSchema.js";
import { DEFAULT_PLUGIN_FILE_NAMES } from "./PluginRegistryConstants.js";

export const jsonSchemaObjectSchema = z.custom(
  (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value),
  "Expected a JSON schema object."
);

export const artifactKindSchema = z.enum(["image", "document", "text", "json", "binary"]);

export const registeredArtifactSchema = z.object({
  id: z.string().min(1),
  kind: artifactKindSchema,
  mime: z.string().min(1),
  label: z.string().min(1).optional(),
  url: z.string().url(),
  sizeMB: z.number().nonnegative(),
  pluginName: z.string().min(1),
  createdAt: z.string().min(1),
  timeZone: z.string().min(1).default(DEFAULT_TIME_ZONE),
  metadata: z.record(z.string(), z.any()).optional()
});

export const storedArtifactRecordSchema = registeredArtifactSchema.extend({
  storage: z.object({
    relativePath: z.string().min(1),
    extension: z.string().min(1)
  })
});

export const artifactDraftSchema = z
  .object({
    kind: artifactKindSchema,
    mime: z.string().min(1).optional(),
    extension: z.string().min(1),
    label: z.string().min(1).optional(),
    text: z.string().optional(),
    binaryBase64: z.string().optional(),
    metadata: z.record(z.string(), z.any()).optional()
  })
  .superRefine((value, ctx) => {
    if (!value.text && !value.binaryBase64) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "An artifact draft must provide text or binaryBase64."
      });
    }
  });

export const pluginProcessResultSchema = z.object({
  summary: z.string().min(1),
  outputs: z.unknown().optional(),
  artifactDrafts: z.array(artifactDraftSchema).default([])
});

export const pluginExecutionResultSchema = z.object({
  summary: z.string().min(1),
  outputs: z.unknown().optional(),
  artifacts: z.array(registeredArtifactSchema).default([])
});

const artifactDeclarationSchema = z
  .object({
    enabled: z.boolean().default(false),
    namespace: z.string().min(1).optional(),
    allowedKinds: z.array(artifactKindSchema).default([]),
    maxCount: z.number().int().positive().optional()
  })
  .superRefine((value, ctx) => {
    if (value.enabled && value.allowedKinds.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["allowedKinds"],
        message: "artifacts.allowedKinds is required when artifacts.enabled is true."
      });
    }
  });

const executionSchema = z
  .object({
    type: z.literal("process"),
    runtime: z.enum(["node", "python", "powershell", "command"]),
    entry: z.string().min(1).optional(),
    command: z.string().min(1).optional(),
    args: z.array(z.string()).default([]),
    cwd: z.string().optional(),
    shell: z.boolean().default(false),
    stdin: z.literal("json").default("json"),
    stdout: z.literal("json").default("json")
  })
  .superRefine((value, ctx) => {
    if (value.runtime === "command" && !value.command) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["command"],
        message: "execution.command is required when runtime is command."
      });
    }

    if (value.runtime !== "command" && !value.entry) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["entry"],
        message: "execution.entry is required for node/python/powershell plugins."
      });
    }
  });

const permissionsSchema = z.object({
  network: z.boolean().default(false),
  filesystem: z.enum(["none", "read", "write"]).default("none"),
  shell: z.boolean().default(false)
});

const pluginModelGuidanceSchema = z.object({
  whenToUse: z.array(z.string().min(1)).default([]),
  whenNotToUse: z.array(z.string().min(1)).default([]),
  successCriteria: z.array(z.string().min(1)).default([]),
  caveats: z.array(z.string().min(1)).default([]),
  argumentNotes: z.record(z.string(), z.string().min(1)).default({})
});

export const pluginManifestSchema = z.object({
  name: z.string().min(1),
  title: z.string().min(1),
  description: z.string().min(1),
  keywords: z.array(z.string()).default([]),
  envPrefix: z.string().min(1).optional(),
  skillPromptFile: z.string().min(1).default(DEFAULT_PLUGIN_FILE_NAMES.skillPrompt),
  packageFile: z.string().min(1).default(DEFAULT_PLUGIN_FILE_NAMES.package),
  execution: executionSchema,
  permissions: permissionsSchema.default({}),
  artifacts: artifactDeclarationSchema.default({ enabled: false, allowedKinds: [] }),
  modelGuidance: pluginModelGuidanceSchema.default({}),
  runtimeIntent: RuntimeIntentProfileSchema.default({}),
  configSchema: jsonSchemaObjectSchema,
  inputSchema: jsonSchemaObjectSchema,
  outputsSchema: jsonSchemaObjectSchema
});
