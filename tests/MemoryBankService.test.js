import assert from "node:assert/strict";
import { readdir, rm } from "node:fs/promises";
import { resolve } from "node:path";

import {
  MemoryBankRepository,
  MemoryBankService
} from "../src/index.js";
import { parseXmlRoot } from "./helpers/XmlTestUtils.js";

async function runCase(name, fn) {
  try {
    await fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    throw error;
  }
}

const projectRoot = process.cwd();
const memoryDir = ".memory/testMemoryBankService";
const absoluteMemoryDir = resolve(projectRoot, memoryDir);

async function resetMemoryDir() {
  await rm(absoluteMemoryDir, { recursive: true, force: true });
}

function createService(snapshotOnWrite = false) {
  const repository = new MemoryBankRepository({
    projectRoot,
    memoryDir
  });
  const service = MemoryBankService.create({
    repository,
    defaultSessionId: "memory-test-session",
    snapshotOnWrite,
    searchConfig: {
      engine: "v1",
      v1: {
        candidates: {
          maxCandidates: 60,
          maxRerankCandidates: 24
        },
        embeddings: {
          enabled: true,
          model: "fake-embed-1",
          batchSize: 16,
          cache: { enabled: false }
        },
        rerank: {
          enabled: false,
          model: "fake-rerank-1",
          maxDocuments: 24
        }
      }
    },
    embeddingsClient: createFakeEmbeddingsClient()
  });

  return {
    repository,
    service
  };
}

function createFakeEmbeddingsClient() {
  function embedOne(text) {
    const value = String(text ?? "").toLowerCase();
    const structured = value.includes("structured") ? 1 : 0;
    const retrieval = value.includes("retrieval") ? 1 : 0;
    const migration = value.includes("migration") ? 1 : 0;
    return [structured + retrieval, migration, value.includes("framework") ? 1 : 0];
  }

  return {
    async embedText(text) {
      return embedOne(text);
    },
    async embedTexts(texts) {
      return (Array.isArray(texts) ? texts : []).map((text) => embedOne(text));
    }
  };
}

await resetMemoryDir();

try {
  await runCase("lists default banks, persists entries, and creates underscore-safe snapshot ids", async () => {
    await resetMemoryDir();
    const { repository, service } = createService(true);

    const listed = await service.listBanks({
      sessionId: "memory-test-session"
    });
    const written = await service.upsertEntry({
      bankId: "project",
      title: "XML runtime memory routing",
      summary: "Use memory.* classified banks instead of legacy free-form scene query logic.",
      tags: ["memory", "architecture"],
      entities: ["XmlSkillRuntime", "RuntimeToolCatalog"],
      importance: 5
    }, {
      sessionId: "memory-test-session"
    });
    const context = await service.buildRuntimeContext({
      sessionId: "memory-test-session"
    });
    const contextXml = await service.buildMemoryBankContextXml({
      sessionId: "memory-test-session"
    });
    const memoryBankContext = parseXmlRoot(contextXml, "memory_bank_context", {
      projectRoot
    });
    const snapshotFiles = await readdir(repository.getSnapshotsDirectory("project"));

    assert.ok(listed.banks.some((bank) => bank.bankId === "life"));
    assert.ok(listed.banks.some((bank) => bank.bankId === "emotion"));
    assert.ok(listed.banks.some((bank) => bank.bankId === "learning"));
    assert.ok(listed.banks.some((bank) => bank.bankId === "project"));
    assert.ok(listed.banks.some((bank) => bank.bankId === "preference"));
    assert.equal(written.session.activeBankId, "project");
    assert.equal(context.activeBank?.bankId, "project");
    assert.equal(context.recentEntries[0]?.entryId, written.entry.entryId);
    assert.equal(memoryBankContext.session?.active_bank_id, "project");
    assert.equal(snapshotFiles.length, 1);
    assert.doesNotMatch(snapshotFiles[0], /:/);
    assert.match(snapshotFiles[0], /_utc_plus_/);
  });

  await runCase("defines custom banks, links entries, and supports hybrid, linked, and recent retrieval", async () => {
    await resetMemoryDir();
    const { service } = createService(false);

    const customBank = await service.defineBank({
      bankId: "research",
      title: "Research Notes",
      description: "Investigation notes for framework evolution.",
      focusAreas: ["analysis", "migration"],
      retrievalGuidance: ["Use when the task asks for investigation history or migration rationale."],
      keywords: ["research", "migration"]
    }, {
      sessionId: "memory-test-session"
    });
    const projectEntry = await service.upsertEntry({
      bankId: "project",
      title: "Framework memory routing",
      summary: "Route persistent framework decisions through memory.* classified banks.",
      tags: ["framework", "memory"],
      entities: ["XmlSkillRuntime", "memory.*"],
      importance: 5
    }, {
      sessionId: "memory-test-session"
    });
    const learningEntry = await service.upsertEntry({
      bankId: "learning",
      title: "Structured retrieval protocol",
      summary: "Structured retrieval is more stable than loose natural-language retrieval prompts.",
      tags: ["retrieval", "protocol"],
      entities: ["SceneMemory", "MemoryBankService"],
      importance: 4
    }, {
      sessionId: "memory-test-session"
    });
    const researchEntry = await service.upsertEntry({
      bankId: "research",
      title: "Spatial IR migration notes",
      summary: "Delete legacy free-form scene lookup exposure and keep structured scene.* and memory.* tools.",
      tags: ["migration", "spatial-ir"],
      entities: ["scene tools", "Spatial IR"],
      importance: 4
    }, {
      sessionId: "memory-test-session"
    });
    const linked = await service.linkEntries({
      sourceBankId: "research",
      sourceEntryId: researchEntry.entry.entryId,
      targetBankId: "project",
      targetEntryId: projectEntry.entry.entryId,
      relation: "drives"
    }, {
      sessionId: "memory-test-session"
    });
    const hybridSearch = await service.searchEntries({
      mode: "hybrid",
      bankIds: ["project", "learning", "research"],
      query: "structured retrieval",
      importanceAtLeast: 4
    }, {
      sessionId: "memory-test-session"
    });
    const linkedSearch = await service.searchEntries({
      mode: "linked",
      bankId: "research",
      entryId: researchEntry.entry.entryId
    }, {
      sessionId: "memory-test-session"
    });
    const recentSearch = await service.searchEntries({
      mode: "recent",
      limit: 2
    }, {
      sessionId: "memory-test-session"
    });

    assert.equal(customBank.bank.bankId, "research");
    assert.equal(linked.link.relation, "drives");
    assert.ok(hybridSearch.hits.some((hit) => hit.entryId === learningEntry.entry.entryId));
    assert.equal(linkedSearch.hits[0]?.entryId, projectEntry.entry.entryId);
    assert.equal(recentSearch.hits[0]?.entryId, projectEntry.entry.entryId);
    assert.equal(recentSearch.hits[1]?.entryId, learningEntry.entry.entryId);
    assert.equal(recentSearch.hits.length, 2);
  });

  console.log("All memory bank service checks passed.");
} finally {
  await resetMemoryDir();
}
