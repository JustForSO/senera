import {
  MemoryReadEntryInputSchema,
  MemoryReadEntryOutputSchema,
  MemorySearchEntriesInputSchema,
  MemorySearchEntriesOutputSchema
} from "../MemoryToolSchemas.js";
import { MemoryToolGroups, withMemoryToolGroup } from "../MemoryToolGroups.js";

export function createMemoryRetrievalTools(memoryBankService) {
  return [
    withMemoryToolGroup(MemoryToolGroups.retrieval, {
      name: "memory.search_entries",
      title: "Search Memory Entries",
      description: "Run structured retrieval over one or more memory banks using hybrid filters, recent access, or linked-entry traversal.",
      keywords: ["memory", "search", "retrieve", "recent", "linked"],
      runtimeIntent: {
        verbs: ["search", "retrieve", "recall", "find", "lookup", "检索", "查询", "回忆"],
        subjects: ["memory entries", "memory history", "linked memory", "记忆条目", "记忆历史"],
        scenarios: ["search durable context across one or more memory banks"],
        operations: ["retrieve", "search"]
      },
      inputSchema: MemorySearchEntriesInputSchema,
      outputsSchema: MemorySearchEntriesOutputSchema,
      modelGuidance: {
        whenToUse: [
          "Use when you need structured retrieval from persistent memory banks.",
          "Prefer this over free-form asking the model to remember prior context."
        ],
        whenNotToUse: [
          "Do not use hybrid mode without a query."
        ],
        argumentNotes: {
          mode: "Choose hybrid for semantic search (requires query), recent for session recency, or linked for graph traversal from one entry.",
          bankId: "Use bankId when the retrieval target is known. Otherwise search across banks or use list_banks first."
        }
      },
      requiredInputs: ["mode"],
      optionalInputs: ["bankId", "bankIds", "query", "tags", "entities", "importanceAtLeast", "limit", "rememberBank", "entryId", "relation"],
      async execute(input, options = {}) {
        const outputs = await memoryBankService.searchEntries(input, {
          sessionId: options.sessionId
        });
        return {
          summary: `Memory search in ${outputs.mode} mode returned ${outputs.hits.length} hit(s).`,
          outputs
        };
      }
    }),
    withMemoryToolGroup(MemoryToolGroups.retrieval, {
      name: "memory.read_entry",
      title: "Read Memory Entry",
      description: "Read one structured memory entry in detail, including linked related entries.",
      keywords: ["memory", "read", "entry", "detail"],
      runtimeIntent: {
        verbs: ["read", "open", "inspect", "detail", "读取", "查看", "详情"],
        subjects: ["memory entry detail", "linked entry context", "记忆详情"],
        scenarios: ["inspect one exact memory entry after search or routing"],
        operations: ["retrieve", "inspect"]
      },
      inputSchema: MemoryReadEntryInputSchema,
      outputsSchema: MemoryReadEntryOutputSchema,
      modelGuidance: {
        whenToUse: [
          "Use after search when one exact memory entry needs full details."
        ],
        whenNotToUse: [
          "Do not use when a search result summary is already sufficient."
        ],
        argumentNotes: {
          bankId: "Bank containing the target entry.",
          entryId: "Exact entry id returned by earlier search or write steps."
        }
      },
      requiredInputs: ["bankId", "entryId"],
      optionalInputs: ["rememberBank"],
      async execute(input, options = {}) {
        const outputs = await memoryBankService.readEntry(input, {
          sessionId: options.sessionId
        });
        return {
          summary: `Read memory entry "${outputs.entry.entryId}" from bank "${outputs.bank.bankId}".`,
          outputs
        };
      }
    })
  ];
}
