import {
  MemoryDefineBankInputSchema,
  MemoryDefineBankOutputSchema,
  MemoryListBanksInputSchema,
  MemoryListBanksOutputSchema
} from "../MemoryToolSchemas.js";
import { MemoryToolGroups, withMemoryToolGroup } from "../MemoryToolGroups.js";

export function createMemoryCatalogTools(memoryBankService) {
  return [
    withMemoryToolGroup(MemoryToolGroups.catalog, {
      name: "memory.list_banks",
      title: "List Memory Banks",
      description: "List fixed and custom memory banks, including their focus areas, retrieval guidance, and entry statistics.",
      keywords: ["memory", "banks", "catalog", "routing", "classification"],
      runtimeIntent: {
        verbs: ["list", "show", "catalog", "route", "discover", "列出", "查看", "路由"],
        subjects: ["memory banks", "memory categories", "分类库", "记忆分类"],
        scenarios: ["discover which memory banks exist before writing or retrieval"],
        operations: ["catalog", "route"]
      },
      inputSchema: MemoryListBanksInputSchema,
      outputsSchema: MemoryListBanksOutputSchema,
      modelGuidance: {
        whenToUse: [
          "Use when you need to choose the correct classified memory bank before writing or retrieval.",
          "Use when the request asks what persistent memory libraries exist."
        ],
        whenNotToUse: [
          "Do not use when the target bank is already explicit and stable in context."
        ],
        argumentNotes: {
          sessionId: "Optional session id. Omit to use the default shared memory-bank session."
        }
      },
      optionalInputs: ["sessionId"],
      async execute(input, options = {}) {
        const outputs = await memoryBankService.listBanks({
          sessionId: input.sessionId ?? options.sessionId
        });
        return {
          summary: `Memory-bank catalog lists ${outputs.banks.length} bank(s).`,
          outputs
        };
      }
    }),
    withMemoryToolGroup(MemoryToolGroups.catalog, {
      name: "memory.define_bank",
      title: "Define Custom Memory Bank",
      description: "Define or update a custom memory bank so the framework can extend beyond the fixed default memory categories.",
      keywords: ["memory", "bank", "custom", "define", "extend"],
      runtimeIntent: {
        verbs: ["define", "create", "extend", "add", "定义", "创建", "扩展"],
        subjects: ["custom memory bank", "memory taxonomy", "自定义分类库"],
        scenarios: ["extend the memory taxonomy with a new bank"],
        operations: ["define", "write"]
      },
      runtimeContract: {
        category: "writing",
        concurrency: "serialized",
        effects: {
          reads: ["memory_bank_catalog", "memory_session"],
          writes: ["memory_bank_catalog", "memory_session"]
        }
      },
      inputSchema: MemoryDefineBankInputSchema,
      outputsSchema: MemoryDefineBankOutputSchema,
      modelGuidance: {
        whenToUse: [
          "Use when the default banks are insufficient and the framework needs a new structured bank.",
          "Use to extend the memory taxonomy without changing code."
        ],
        whenNotToUse: [
          "Do not use to overwrite built-in banks such as life, emotion, learning, project, or preference."
        ],
        argumentNotes: {
          bankId: "Stable custom bank id.",
          focusAreas: "Short phrases describing what belongs in the bank.",
          retrievalGuidance: "How future retrieval should route requests into the bank.",
          routingProfile: "Optional declarative routing metadata with aliases and per-operation intent signals."
        }
      },
      requiredInputs: ["bankId", "title", "description"],
      optionalInputs: ["focusAreas", "writeGuidance", "retrievalGuidance", "keywords", "routingProfile", "activate"],
      async execute(input, options = {}) {
        const outputs = await memoryBankService.defineBank(input, {
          sessionId: options.sessionId
        });
        return {
          summary: `Defined custom memory bank "${outputs.bank.bankId}".`,
          outputs
        };
      }
    })
  ];
}
