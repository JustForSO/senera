import { createMemoryCatalogTools } from "./categories/MemoryCatalogTools.js";
import { createMemoryInspectionTools } from "./categories/MemoryInspectionTools.js";
import { createMemoryRetrievalTools } from "./categories/MemoryRetrievalTools.js";
import { createMemoryWritingTools } from "./categories/MemoryWritingTools.js";

export function createMemoryRuntimeTools(memoryBankService) {
  return [
    ...createMemoryCatalogTools(memoryBankService),
    ...createMemoryWritingTools(memoryBankService),
    ...createMemoryRetrievalTools(memoryBankService),
    ...createMemoryInspectionTools(memoryBankService)
  ];
}
