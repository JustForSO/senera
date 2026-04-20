import {
  MemoryGetStatsInputSchema,
  MemoryGetStatsOutputSchema
} from "../MemoryToolSchemas.js";
import { MemoryToolGroups, withMemoryToolGroup } from "../MemoryToolGroups.js";

export function createMemoryInspectionTools(memoryBankService) {
  return [
    withMemoryToolGroup(MemoryToolGroups.inspection, {
      name: "memory.get_stats",
      title: "Get Memory Stats",
      description: "Inspect global memory-bank statistics or stats for one specific bank.",
      keywords: ["memory", "stats", "inspection", "summary"],
      runtimeIntent: {
        verbs: ["inspect", "count", "summarize", "stats", "统计", "检查", "概览"],
        subjects: ["memory stats", "bank stats", "记忆统计"],
        scenarios: ["inspect memory population and bank health"],
        operations: ["inspect"]
      },
      inputSchema: MemoryGetStatsInputSchema,
      outputsSchema: MemoryGetStatsOutputSchema,
      modelGuidance: {
        whenToUse: [
          "Use when you need to confirm bank population, entry counts, or global memory-bank health."
        ],
        whenNotToUse: [
          "Do not use when the task needs actual memory entry content."
        ],
        argumentNotes: {
          bankId: "Optional bank id. Omit to inspect global memory-bank state."
        }
      },
      optionalInputs: ["bankId"],
      async execute(input, options = {}) {
        const outputs = await memoryBankService.getStats(input, {
          sessionId: options.sessionId
        });
        const scope = outputs.bank ? outputs.bank.bankId : "global";
        return {
          summary: `Reported ${scope} memory-bank statistics.`,
          outputs
        };
      }
    })
  ];
}
