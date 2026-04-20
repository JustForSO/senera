import { z } from "zod";

import { DEFAULT_PROMPT_TEMPLATE_FILE } from "./PromptConstants.js";

export const promptContentTypeSchema = z.enum(["markdown", "text", "xml"]);
export const promptKindSchema = z.enum(["system", "repair", "pluginSkill", "message"]);

export const promptVariableSchema = z.object({
  description: z.string().min(1).optional(),
  required: z.boolean().default(true)
});

export const promptManifestSchema = z.object({
  name: z.string().min(1),
  title: z.string().min(1),
  kind: promptKindSchema,
  description: z.string().min(1).optional(),
  templateFile: z.string().min(1).default(DEFAULT_PROMPT_TEMPLATE_FILE),
  contentType: promptContentTypeSchema.default("markdown"),
  trim: z.boolean().default(true),
  strictVariables: z.boolean().optional(),
  variables: z.record(z.string(), promptVariableSchema).default({})
});
