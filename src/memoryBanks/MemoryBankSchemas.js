import { z } from "zod";

import { DEFAULT_TIME_ZONE } from "../shared/DateTime.js";
import { RuntimeIntentProfileSchema } from "../shared/RuntimeIntentSchema.js";

const PositiveIntegerSchema = z.number().int().positive();
const NonNegativeIntegerSchema = z.number().int().nonnegative();

export const MemoryImportanceSchema = z.number().int().min(1).max(5);

export const MemoryBankRoutingProfileSchema = z.object({
  aliases: z.array(z.string().min(1)).default([]),
  intent: RuntimeIntentProfileSchema.default({}),
  operationIntents: z.object({
    general: RuntimeIntentProfileSchema.optional(),
    write: RuntimeIntentProfileSchema.optional(),
    retrieve: RuntimeIntentProfileSchema.optional()
  }).default({})
});

export const MemoryBankDefinitionSchema = z.object({
  bankId: z.string().min(1),
  title: z.string().min(1),
  description: z.string().min(1),
  focusAreas: z.array(z.string().min(1)).default([]),
  writeGuidance: z.array(z.string().min(1)).default([]),
  retrievalGuidance: z.array(z.string().min(1)).default([]),
  keywords: z.array(z.string().min(1)).default([]),
  routingProfile: MemoryBankRoutingProfileSchema.default({}),
  kind: z.enum(["default", "custom"]).default("default")
});

export const MemoryEntryLinkSchema = z.object({
  targetBankId: z.string().min(1),
  targetEntryId: z.string().min(1),
  relation: z.string().min(1),
  note: z.string().min(1).optional()
});

export const MemoryEntrySourceSchema = z.object({
  kind: z.string().min(1),
  sourceId: z.string().min(1).optional(),
  sessionId: z.string().min(1).optional()
});

export const MemoryEntrySchema = z.object({
  entryId: z.string().min(1),
  bankId: z.string().min(1),
  title: z.string().min(1),
  summary: z.string().min(1),
  content: z.string().min(1).optional(),
  importance: MemoryImportanceSchema.default(3),
  tags: z.array(z.string().min(1)).default([]),
  entities: z.array(z.string().min(1)).default([]),
  aliases: z.array(z.string().min(1)).default([]),
  links: z.array(MemoryEntryLinkSchema).default([]),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  source: MemoryEntrySourceSchema.optional()
});

export const MemoryBankSchema = z.object({
  definition: MemoryBankDefinitionSchema,
  entries: z.array(MemoryEntrySchema).default([]),
  updatedAt: z.string().min(1)
});

export const MemoryBankEntryRefSchema = z.object({
  bankId: z.string().min(1),
  entryId: z.string().min(1)
});

export const MemoryBankSessionSchema = z.object({
  sessionId: z.string().min(1),
  activeBankId: z.string().min(1).optional(),
  recentEntries: z.array(MemoryBankEntryRefSchema).default([]),
  bankIds: z.array(z.string().min(1)).default([]),
  updatedAt: z.string().min(1),
  timeZone: z.string().min(1).default(DEFAULT_TIME_ZONE)
});

export const MemoryBankStatsSchema = z.object({
  entryCount: NonNegativeIntegerSchema,
  importantEntryCount: NonNegativeIntegerSchema,
  tagCount: NonNegativeIntegerSchema,
  entityCount: NonNegativeIntegerSchema,
  linkCount: NonNegativeIntegerSchema,
  recentUpdatedAt: z.string().min(1).optional()
});

export const MemorySearchHitSchema = z.object({
  bankId: z.string().min(1),
  entryId: z.string().min(1),
  title: z.string().min(1),
  summary: z.string().min(1),
  importance: MemoryImportanceSchema,
  tags: z.array(z.string().min(1)).default([]),
  entities: z.array(z.string().min(1)).default([]),
  score: z.number().finite(),
  reasons: z.array(z.string().min(1)).default([])
});

export const MemoryBankSnapshotSchema = z.object({
  snapshotId: z.string().min(1),
  bankId: z.string().min(1),
  savedAt: z.string().min(1),
  reason: z.string().min(1).optional(),
  bank: MemoryBankSchema
});

export const MemoryBankSummarySchema = z.object({
  bankId: z.string().min(1),
  title: z.string().min(1),
  description: z.string().min(1),
  kind: z.enum(["default", "custom"]),
  stats: MemoryBankStatsSchema,
  isActive: z.boolean(),
  focusAreas: z.array(z.string().min(1)).default([]),
  writeGuidance: z.array(z.string().min(1)).default([]),
  retrievalGuidance: z.array(z.string().min(1)).default([]),
  keywords: z.array(z.string().min(1)).default([]),
  routingProfile: MemoryBankRoutingProfileSchema.default({})
});

export const MemoryGlobalStatsSchema = z.object({
  bankCount: NonNegativeIntegerSchema,
  entryCount: NonNegativeIntegerSchema,
  importantEntryCount: NonNegativeIntegerSchema,
  tagCount: NonNegativeIntegerSchema,
  entityCount: NonNegativeIntegerSchema,
  linkCount: NonNegativeIntegerSchema
});

export const MemorySearchQuerySchema = z.object({
  query: z.string().min(1).optional(),
  tags: z.array(z.string().min(1)).default([]),
  entities: z.array(z.string().min(1)).default([]),
  importanceAtLeast: PositiveIntegerSchema.max(5).optional(),
  limit: PositiveIntegerSchema.optional()
});
