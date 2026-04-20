import { z } from "zod";

import { zodSchemaToJsonSchema } from "../../jsonSchema/index.js";
import {
  MemoryBankDefinitionSchema,
  MemoryBankRoutingProfileSchema,
  MemoryBankSessionSchema,
  MemoryBankSummarySchema,
  MemoryEntryLinkSchema,
  MemoryEntrySchema,
  MemoryGlobalStatsSchema,
  MemoryImportanceSchema,
  MemorySearchHitSchema
} from "../../memoryBanks/MemoryBankSchemas.js";

const PositiveIntegerSchema = z.number().int().positive();

const MemoryEntryDetailSchema = MemoryEntrySchema.pick({
  entryId: true,
  bankId: true,
  title: true,
  summary: true,
  content: true,
  importance: true,
  tags: true,
  entities: true,
  aliases: true,
  links: true,
  createdAt: true,
  updatedAt: true
});

const RelatedEntrySchema = MemoryEntryDetailSchema.extend({
  relation: z.string().min(1).optional(),
  relationNote: z.string().min(1).optional()
});

export const MemoryListBanksInputZodSchema = z.object({
  sessionId: z.string().min(1).optional()
});

export const MemoryListBanksOutputZodSchema = z.object({
  session: MemoryBankSessionSchema,
  banks: z.array(MemoryBankSummarySchema).default([]),
  stats: MemoryGlobalStatsSchema
});

export const MemoryDefineBankInputZodSchema = z.object({
  bankId: z.string().min(1),
  title: z.string().min(1),
  description: z.string().min(1),
  focusAreas: z.array(z.string().min(1)).default([]),
  writeGuidance: z.array(z.string().min(1)).default([]),
  retrievalGuidance: z.array(z.string().min(1)).default([]),
  keywords: z.array(z.string().min(1)).default([]),
  routingProfile: MemoryBankRoutingProfileSchema.optional(),
  activate: z.boolean().optional()
});

export const MemoryDefineBankOutputZodSchema = z.object({
  session: MemoryBankSessionSchema,
  bank: MemoryBankSummarySchema
});

export const MemoryWriteEntryInputZodSchema = z.object({
  bankId: z.string().min(1),
  entryId: z.string().min(1).optional(),
  title: z.string().min(1),
  summary: z.string().min(1),
  content: z.string().min(1).optional(),
  importance: MemoryImportanceSchema.optional(),
  tags: z.array(z.string().min(1)).default([]),
  entities: z.array(z.string().min(1)).default([]),
  aliases: z.array(z.string().min(1)).default([]),
  links: z.array(MemoryEntryLinkSchema).default([]),
  source: MemoryEntrySchema.shape.source.optional(),
  activate: z.boolean().optional()
});

export const MemoryWriteEntryOutputZodSchema = z.object({
  session: MemoryBankSessionSchema,
  bank: MemoryBankSummarySchema,
  entry: MemoryEntryDetailSchema
});

export const MemorySearchEntriesHybridInputZodSchema = z.object({
  mode: z.literal("hybrid"),
  bankId: z.string().min(1).optional(),
  bankIds: z.array(z.string().min(1)).default([]),
  query: z.string().min(1),
  tags: z.array(z.string().min(1)).default([]),
  entities: z.array(z.string().min(1)).default([]),
  importanceAtLeast: PositiveIntegerSchema.max(5).optional(),
  limit: PositiveIntegerSchema.optional(),
  rememberBank: z.boolean().optional()
});

export const MemorySearchEntriesRecentInputZodSchema = z.object({
  mode: z.literal("recent"),
  bankId: z.string().min(1).optional(),
  limit: PositiveIntegerSchema.optional(),
  rememberBank: z.boolean().optional()
});

export const MemorySearchEntriesLinkedInputZodSchema = z.object({
  mode: z.literal("linked"),
  bankId: z.string().min(1),
  entryId: z.string().min(1),
  relation: z.string().min(1).optional(),
  limit: PositiveIntegerSchema.optional(),
  rememberBank: z.boolean().optional()
});

export const MemorySearchEntriesInputZodSchema = z.discriminatedUnion("mode", [
  MemorySearchEntriesHybridInputZodSchema,
  MemorySearchEntriesRecentInputZodSchema,
  MemorySearchEntriesLinkedInputZodSchema
]);

export const MemorySearchEntriesOutputZodSchema = z.object({
  session: MemoryBankSessionSchema,
  mode: z.enum(["hybrid", "recent", "linked"]),
  hits: z.array(MemorySearchHitSchema).default([]),
  total: z.number().int().nonnegative()
});

export const MemoryReadEntryInputZodSchema = z.object({
  bankId: z.string().min(1),
  entryId: z.string().min(1),
  rememberBank: z.boolean().optional()
});

export const MemoryReadEntryOutputZodSchema = z.object({
  session: MemoryBankSessionSchema,
  bank: MemoryBankSummarySchema,
  entry: MemoryEntryDetailSchema,
  relatedEntries: z.array(RelatedEntrySchema).default([])
});

export const MemoryLinkEntriesInputZodSchema = z.object({
  sourceBankId: z.string().min(1),
  sourceEntryId: z.string().min(1),
  targetBankId: z.string().min(1),
  targetEntryId: z.string().min(1),
  relation: z.string().min(1),
  reverseRelation: z.string().min(1).optional(),
  note: z.string().min(1).optional(),
  bidirectional: z.boolean().optional()
});

export const MemoryLinkEntriesOutputZodSchema = z.object({
  session: MemoryBankSessionSchema,
  sourceBank: MemoryBankSummarySchema,
  targetBank: MemoryBankSummarySchema,
  link: z.object({
    sourceBankId: z.string().min(1),
    sourceEntryId: z.string().min(1),
    targetBankId: z.string().min(1),
    targetEntryId: z.string().min(1),
    relation: z.string().min(1),
    bidirectional: z.boolean()
  })
});

export const MemoryGetStatsInputZodSchema = z.object({
  bankId: z.string().min(1).optional()
});

export const MemoryGetStatsOutputZodSchema = z.object({
  session: MemoryBankSessionSchema,
  bank: MemoryBankSummarySchema.optional(),
  banks: z.array(MemoryBankSummarySchema).default([]),
  stats: MemoryGlobalStatsSchema.optional()
});

export const MemoryListBanksInputSchema = toJsonSchema(MemoryListBanksInputZodSchema);
export const MemoryListBanksOutputSchema = toJsonSchema(MemoryListBanksOutputZodSchema);
export const MemoryDefineBankInputSchema = toJsonSchema(MemoryDefineBankInputZodSchema);
export const MemoryDefineBankOutputSchema = toJsonSchema(MemoryDefineBankOutputZodSchema);
export const MemoryWriteEntryInputSchema = toJsonSchema(MemoryWriteEntryInputZodSchema);
export const MemoryWriteEntryOutputSchema = toJsonSchema(MemoryWriteEntryOutputZodSchema);
export const MemorySearchEntriesInputSchema = toJsonSchema(MemorySearchEntriesInputZodSchema);
export const MemorySearchEntriesOutputSchema = toJsonSchema(MemorySearchEntriesOutputZodSchema);
export const MemoryReadEntryInputSchema = toJsonSchema(MemoryReadEntryInputZodSchema);
export const MemoryReadEntryOutputSchema = toJsonSchema(MemoryReadEntryOutputZodSchema);
export const MemoryLinkEntriesInputSchema = toJsonSchema(MemoryLinkEntriesInputZodSchema);
export const MemoryLinkEntriesOutputSchema = toJsonSchema(MemoryLinkEntriesOutputZodSchema);
export const MemoryGetStatsInputSchema = toJsonSchema(MemoryGetStatsInputZodSchema);
export const MemoryGetStatsOutputSchema = toJsonSchema(MemoryGetStatsOutputZodSchema);

function toJsonSchema(schema) {
  return zodSchemaToJsonSchema(schema);
}
