import { z } from "zod";

import { RuntimeIntentProfileSchema } from "../../shared/RuntimeIntentSchema.js";

const stdioTransportSchema = z.object({
  type: z.literal("stdio"),
  command: z.string().min(1),
  args: z.array(z.string()).default([]),
  cwd: z.string().min(1).optional(),
  env: z.record(z.string(), z.string()).default({}),
  shell: z.boolean().default(false)
});

const inMemoryTransportSchema = z.object({
  type: z.literal("in_memory")
});

export const mcpInitializeConfigSchema = z.object({
  protocolVersion: z.string().min(1).default("2024-11-05"),
  capabilities: z.record(z.string(), z.any()).default({})
});

export const mcpTransportConfigSchema = z.discriminatedUnion("type", [
  stdioTransportSchema,
  inMemoryTransportSchema
]);

export const mcpServerConfigSchema = z.object({
  serverId: z.string().min(1),
  title: z.string().min(1).optional(),
  enabled: z.boolean().default(true),
  transport: mcpTransportConfigSchema,
  discovery: z.object({
    refreshTtlMs: z.coerce.number().int().min(0).default(60_000)
  }).default({}),
  lifecycle: z.object({
    initializeTimeoutMs: z.coerce.number().int().positive().default(15_000),
    requestTimeoutMs: z.coerce.number().int().positive().default(20_000)
  }).default({}),
  exposure: z.object({
    namePrefix: z.string().min(1).optional(),
    includeTools: z.array(z.string().min(1)).default([]),
    excludeTools: z.array(z.string().min(1)).default([]),
    includeResources: z.array(z.string().min(1)).default([]),
    excludeResources: z.array(z.string().min(1)).default([]),
    includePrompts: z.array(z.string().min(1)).default([]),
    excludePrompts: z.array(z.string().min(1)).default([])
  }).default({}),
  metadata: z.object({
    keywords: z.array(z.string().min(1)).default([]),
    whenToUse: z.array(z.string().min(1)).default([]),
    whenNotToUse: z.array(z.string().min(1)).default([]),
    successCriteria: z.array(z.string().min(1)).default([]),
    runtimeIntent: RuntimeIntentProfileSchema.default({}),
    runtimeContract: z.record(z.string(), z.any()).default({}),
    toolHints: z.record(z.string(), z.record(z.string(), z.any())).default({})
  }).default({})
});

export const mcpRuntimeConfigSchema = z.object({
  enabled: z.boolean().default(true),
  maxSessionIdleMs: z.coerce.number().int().positive().default(300_000),
  clientInfo: z.object({
    name: z.string().min(1).default("xml-skill-runtime"),
    version: z.string().min(1).default("1.0.0")
  }).default({}),
  initialize: mcpInitializeConfigSchema.default({}),
  servers: z.array(mcpServerConfigSchema).default([])
});
