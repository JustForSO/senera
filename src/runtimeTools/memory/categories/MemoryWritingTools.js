import {
  MemoryLinkEntriesInputSchema,
  MemoryLinkEntriesOutputSchema,
  MemoryWriteEntryInputSchema,
  MemoryWriteEntryOutputSchema
} from "../MemoryToolSchemas.js";
import { MemoryToolGroups, withMemoryToolGroup } from "../MemoryToolGroups.js";

export function createMemoryWritingTools(memoryBankService) {
  return [
    withMemoryToolGroup(MemoryToolGroups.writing, {
      name: "memory.write_entry",
      title: "Write Memory Entry",
      description: "Write or update a structured entry in a chosen memory bank with explicit tags, entities, aliases, and importance.",
      keywords: ["memory", "write", "entry", "store", "persist"],
      runtimeIntent: {
        verbs: ["write", "store", "save", "remember", "persist", "record", "写入", "保存", "记住", "记录"],
        subjects: ["memory entry", "durable note", "shared memory", "记忆条目", "长期信息"],
        scenarios: ["persist durable structured information into a selected memory bank"],
        operations: ["write", "persist"]
      },
      inputSchema: MemoryWriteEntryInputSchema,
      outputsSchema: MemoryWriteEntryOutputSchema,
      modelGuidance: {
        whenToUse: [
          "Use when durable information should be persisted into a classified memory bank.",
          "Use after choosing the bank explicitly instead of relying on implicit free-form memory.",
          "Prefer updating an existing entry (via entryId) over writing near-duplicate entries."
        ],
        whenNotToUse: [
          "Do not use for transient reasoning that should not be persisted."
        ],
        argumentNotes: {
          bankId: "Choose the most appropriate bank such as life, emotion, learning, project, or preference.",
          entryId: "When updating an existing memory, set entryId to the existing id instead of creating a duplicate.",
          summary: "Compact durable summary of the entry.",
          content: "Optional detailed body when a short summary is insufficient.",
          importance: "1 to 5 importance score. Use higher values only for truly durable memory."
        }
      },
      requiredInputs: ["bankId", "title", "summary"],
      optionalInputs: ["entryId", "content", "importance", "tags", "entities", "aliases", "links", "source", "activate"],
      async execute(input, options = {}) {
        const outputs = await memoryBankService.upsertEntry(input, {
          sessionId: options.sessionId
        });
        return {
          summary: `Wrote entry "${outputs.entry.entryId}" into memory bank "${outputs.bank.bankId}".`,
          outputs
        };
      }
    }),
    withMemoryToolGroup(MemoryToolGroups.writing, {
      name: "memory.link_entries",
      title: "Link Memory Entries",
      description: "Create structured links between entries across the same or different memory banks.",
      keywords: ["memory", "link", "relation", "graph"],
      runtimeIntent: {
        verbs: ["link", "connect", "relate", "associate", "连接", "关联"],
        subjects: ["memory entries", "entry relations", "记忆关联"],
        scenarios: ["create durable graph relations between memory entries"],
        operations: ["write", "link"]
      },
      inputSchema: MemoryLinkEntriesInputSchema,
      outputsSchema: MemoryLinkEntriesOutputSchema,
      modelGuidance: {
        whenToUse: [
          "Use when two memory entries have an explicit durable relation that should be traversable later."
        ],
        whenNotToUse: [
          "Do not use for weak or speculative relations."
        ],
        argumentNotes: {
          relation: "Short stable relation label such as supports, contradicts, elaborates, or depends_on.",
          bidirectional: "Defaults to true. Set false only when the relation should remain one-way."
        }
      },
      requiredInputs: ["sourceBankId", "sourceEntryId", "targetBankId", "targetEntryId", "relation"],
      optionalInputs: ["reverseRelation", "note", "bidirectional"],
      async execute(input, options = {}) {
        const outputs = await memoryBankService.linkEntries(input, {
          sessionId: options.sessionId
        });
        return {
          summary: `Linked ${outputs.link.sourceBankId}/${outputs.link.sourceEntryId} to ${outputs.link.targetBankId}/${outputs.link.targetEntryId}.`,
          outputs
        };
      }
    })
  ];
}
