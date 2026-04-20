import { relative, resolve as resolvePath } from "node:path";
import { create } from "xmlbuilder2";

import { DEFAULT_TIME_ZONE, formatZonedTimestamp, formatZonedTimestampToken } from "../shared/DateTime.js";
import {
  getDefaultMemoryBankDefinition,
  getDefaultMemoryBankDefinitions
} from "./MemoryBankCatalog.js";
import { MemoryBankRepository } from "./MemoryBankRepository.js";
import { MemoryEmbeddingsRepository } from "./MemoryEmbeddingsRepository.js";
import { MemorySearchEngineV1 } from "./search/MemorySearchEngineV1.js";
import {
  MemoryBankDefinitionSchema,
  MemoryBankSchema,
  MemoryBankSessionSchema,
  MemoryEntryLinkSchema,
  MemoryEntrySchema,
  MemoryGlobalStatsSchema,
  MemorySearchHitSchema
} from "./MemoryBankSchemas.js";
import {
  normalizeMemoryText,
  slugifyMemoryToken,
  uniqueStrings
} from "./MemoryText.js";

const DEFAULT_RECENT_ENTRY_LIMIT = 5;
const DEFAULT_SEARCH_LIMIT = 8;

export class MemoryBankService {
  constructor(options) {
    this.repository = options.repository;
    this.defaultSessionId = options.defaultSessionId ?? "default";
    this.snapshotOnWrite = options.snapshotOnWrite ?? true;
    this.timeZone = options.timeZone ?? DEFAULT_TIME_ZONE;
    this.searchConfig = normalizeMemorySearchConfig(options.searchConfig);
    this.embeddingsClient = options.embeddingsClient ?? null;
    this.rerankClient = options.rerankClient ?? null;
    this.embeddingsRepository = options.embeddingsRepository ?? null;
    this.searchEngineV1 = options.searchEngineV1 ?? new MemorySearchEngineV1({
      config: this.searchConfig.v1,
      embeddingsClient: this.embeddingsClient,
      rerankClient: this.rerankClient,
      embeddingsRepository: this.embeddingsRepository
    });
    this.defaultDefinitions = new Map(
      (options.defaultDefinitions ?? getDefaultMemoryBankDefinitions())
        .map((definition) => {
          const validated = MemoryBankDefinitionSchema.parse(definition);
          return [validated.bankId, validated];
        })
    );
  }

  static create(options) {
    const repository = options.repository ?? new MemoryBankRepository({
      projectRoot: options.projectRoot,
      memoryDir: options.memoryDir,
      timeZone: options.timeZone
    });
    const projectRoot = typeof options.projectRoot === "string" && options.projectRoot.trim().length > 0
      ? options.projectRoot
      : typeof repository?.projectRoot === "string" && repository.projectRoot.trim().length > 0
        ? repository.projectRoot
        : null;
    const memoryDir = typeof options.memoryDir === "string" && options.memoryDir.trim().length > 0
      ? options.memoryDir
      : deriveMemoryDirFromRepository(repository, projectRoot);
    const embeddingsRepository = options.embeddingsRepository
      ?? (projectRoot
        ? new MemoryEmbeddingsRepository({
          projectRoot,
          memoryDir
        })
        : null);

    return new MemoryBankService({
      repository,
      embeddingsRepository,
      defaultSessionId: options.defaultSessionId,
      snapshotOnWrite: options.snapshotOnWrite,
      timeZone: options.timeZone,
      defaultDefinitions: options.defaultDefinitions,
      searchConfig: options.searchConfig,
      embeddingsClient: options.embeddingsClient,
      rerankClient: options.rerankClient
    });
  }

  async listBanks(options = {}) {
    const session = await this.getSession(options.sessionId);
    const banks = await this.loadBankSummaries(session);

    return {
      session,
      banks,
      stats: buildGlobalStats(banks)
    };
  }

  async defineBank(input, options = {}) {
    const session = await this.getSession(options.sessionId);
    const existingDefault = this.defaultDefinitions.get(input.bankId);
    if (existingDefault) {
      throw new Error(`Bank "${input.bankId}" is a built-in memory bank and cannot be redefined through memory.define_bank.`);
    }

    const existingBank = await this.repository.readBank(input.bankId);
    const definition = MemoryBankDefinitionSchema.parse({
      ...input,
      kind: "custom"
    });
    const bank = MemoryBankSchema.parse({
      definition,
      entries: existingBank?.entries ?? [],
      updatedAt: nowTimestamp(this.timeZone)
    });

    await this.repository.writeBank(bank);
    const nextSession = await this.updateSession(session, {
      activeBankId: input.activate === false ? session.activeBankId : definition.bankId,
      bankIds: uniqueStrings([...(session.bankIds ?? []), definition.bankId])
    });

    return {
      session: nextSession,
      bank: buildBankSummary(bank, nextSession.activeBankId === definition.bankId)
    };
  }

  async upsertEntry(input, options = {}) {
    const session = await this.getSession(options.sessionId);
    const bank = await this.requireBank(input.bankId);
    const existingEntry = input.entryId
      ? bank.entries.find((entry) => entry.entryId === input.entryId)
      : null;
    const timestamp = nowTimestamp(this.timeZone);
    const entry = MemoryEntrySchema.parse({
      entryId: input.entryId ?? buildMemoryEntryId(input.title, timestamp),
      bankId: bank.definition.bankId,
      title: input.title,
      summary: input.summary,
      ...(input.content ? { content: input.content } : {}),
      importance: input.importance ?? existingEntry?.importance ?? 3,
      tags: uniqueStrings(input.tags ?? existingEntry?.tags ?? []),
      entities: uniqueStrings(input.entities ?? existingEntry?.entities ?? []),
      aliases: uniqueStrings(input.aliases ?? existingEntry?.aliases ?? []),
      links: (input.links ?? existingEntry?.links ?? []).map((link) => MemoryEntryLinkSchema.parse(link)),
      createdAt: existingEntry?.createdAt ?? timestamp,
      updatedAt: timestamp,
      ...(input.source ? { source: input.source } : existingEntry?.source ? { source: existingEntry.source } : {})
    });

    const entries = existingEntry
      ? bank.entries.map((currentEntry) => currentEntry.entryId === entry.entryId ? entry : currentEntry)
      : [...bank.entries, entry];
    const nextBank = MemoryBankSchema.parse({
      definition: bank.definition,
      entries,
      updatedAt: timestamp
    });

    await this.writeBank(nextBank, {
      reason: "memory.write_entry"
    });
    const nextSession = await this.updateSession(session, {
      activeBankId: input.activate === false ? session.activeBankId : nextBank.definition.bankId,
      bankIds: uniqueStrings([...(session.bankIds ?? []), nextBank.definition.bankId]),
      recentEntryRef: {
        bankId: nextBank.definition.bankId,
        entryId: entry.entryId
      }
    });

    return {
      session: nextSession,
      bank: buildBankSummary(nextBank, nextSession.activeBankId === nextBank.definition.bankId),
      entry: buildEntryDetail(entry)
    };
  }

  async readEntry(input, options = {}) {
    const session = await this.getSession(options.sessionId);
    const bank = await this.requireBank(input.bankId);
    const entry = bank.entries.find((item) => item.entryId === input.entryId);
    if (!entry) {
      throw new Error(`Entry "${input.entryId}" was not found in memory bank "${input.bankId}".`);
    }

    const relatedEntries = await this.resolveLinkedEntries(entry.links);
    const nextSession = input.rememberBank === false
      ? session
      : await this.updateSession(session, {
          activeBankId: bank.definition.bankId,
          bankIds: uniqueStrings([...(session.bankIds ?? []), bank.definition.bankId]),
          recentEntryRef: {
            bankId: bank.definition.bankId,
            entryId: entry.entryId
          }
        });

    return {
      session: nextSession,
      bank: buildBankSummary(bank, nextSession.activeBankId === bank.definition.bankId),
      entry: buildEntryDetail(entry),
      relatedEntries
    };
  }

  async searchEntries(input, options = {}) {
    const session = await this.getSession(options.sessionId);
    const mode = input.mode ?? "hybrid";
    const limit = input.limit ?? DEFAULT_SEARCH_LIMIT;
    let hits;

    if (mode === "recent") {
      hits = await this.searchRecentEntries(input, session, limit);
    } else if (mode === "linked") {
      hits = await this.searchLinkedEntries(input, session, limit);
    } else {
      if (this.searchConfig.engine !== "v1") {
        throw new Error(
          `memory.search_entries in hybrid mode requires memory.search.engine=\"v1\" (embeddings + optional rerank). Found \"${this.searchConfig.engine}\".`
        );
      }

      hits = await this.searchHybridEntriesV1(input, session, limit);
    }

    const nextSession = input.rememberBank === false || hits.length === 0
      ? session
      : await this.updateSession(session, {
          activeBankId: input.bankId ?? hits[0].bankId,
          bankIds: uniqueStrings([...(session.bankIds ?? []), ...hits.map((hit) => hit.bankId)]),
          recentEntryRef: {
            bankId: hits[0].bankId,
            entryId: hits[0].entryId
          }
        });

    return {
      session: nextSession,
      mode,
      hits,
      total: hits.length
    };
  }

  async linkEntries(input, options = {}) {
    const session = await this.getSession(options.sessionId);
    const sourceBank = await this.requireBank(input.sourceBankId);
    const targetBank = await this.requireBank(input.targetBankId);
    const sourceEntry = sourceBank.entries.find((entry) => entry.entryId === input.sourceEntryId);
    if (!sourceEntry) {
      throw new Error(`Entry "${input.sourceEntryId}" was not found in memory bank "${input.sourceBankId}".`);
    }
    const targetEntry = targetBank.entries.find((entry) => entry.entryId === input.targetEntryId);
    if (!targetEntry) {
      throw new Error(`Entry "${input.targetEntryId}" was not found in memory bank "${input.targetBankId}".`);
    }

    const timestamp = nowTimestamp(this.timeZone);
    const nextSourceBank = appendEntryLink(sourceBank, sourceEntry.entryId, {
      targetBankId: targetBank.definition.bankId,
      targetEntryId: targetEntry.entryId,
      relation: input.relation,
      ...(input.note ? { note: input.note } : {})
    }, timestamp);

    await this.writeBank(nextSourceBank, {
      reason: "memory.link_entries"
    });

    let nextTargetBank = targetBank;
    if (input.bidirectional !== false) {
      nextTargetBank = appendEntryLink(targetBank, targetEntry.entryId, {
        targetBankId: sourceBank.definition.bankId,
        targetEntryId: sourceEntry.entryId,
        relation: input.reverseRelation ?? input.relation,
        ...(input.note ? { note: input.note } : {})
      }, timestamp);

      await this.writeBank(nextTargetBank, {
        reason: "memory.link_entries"
      });
    }

    const nextSession = await this.updateSession(session, {
      activeBankId: sourceBank.definition.bankId,
      bankIds: uniqueStrings([
        ...(session.bankIds ?? []),
        sourceBank.definition.bankId,
        targetBank.definition.bankId
      ]),
      recentEntryRef: {
        bankId: sourceBank.definition.bankId,
        entryId: sourceEntry.entryId
      }
    });

    return {
      session: nextSession,
      sourceBank: buildBankSummary(nextSourceBank, nextSession.activeBankId === nextSourceBank.definition.bankId),
      targetBank: buildBankSummary(nextTargetBank, nextSession.activeBankId === nextTargetBank.definition.bankId),
      link: {
        sourceBankId: sourceBank.definition.bankId,
        sourceEntryId: sourceEntry.entryId,
        targetBankId: targetBank.definition.bankId,
        targetEntryId: targetEntry.entryId,
        relation: input.relation,
        bidirectional: input.bidirectional !== false
      }
    };
  }

  async getStats(input = {}, options = {}) {
    const session = await this.getSession(options.sessionId);
    if (!input.bankId) {
      const banks = await this.loadBankSummaries(session);
      return {
        session,
        stats: buildGlobalStats(banks),
        banks
      };
    }

    const bank = await this.requireBank(input.bankId);
    return {
      session,
      bank: buildBankSummary(bank, session.activeBankId === bank.definition.bankId)
    };
  }

  async buildRuntimeContext(options = {}) {
    const session = await this.getSession(options.sessionId);
    const banks = await this.loadBankSummaries(session);
    const activeBank = session.activeBankId
      ? banks.find((bank) => bank.bankId === session.activeBankId) ?? null
      : null;
    const recentEntries = await this.resolveRecentEntries(session.recentEntries);

    return {
      session,
      banks,
      activeBank,
      recentEntries,
      summary: buildMemoryBankSummaryText(session, banks, activeBank, recentEntries)
    };
  }

  async buildMemoryBankContextXml(options = {}) {
    const context = await this.buildRuntimeContext(options);
    return buildMemoryBankContextXml(context);
  }

  async getSession(sessionId = this.defaultSessionId) {
    const storedSession = await this.repository.readSession(sessionId);
    if (storedSession) {
      return storedSession;
    }

    return MemoryBankSessionSchema.parse({
      sessionId,
      bankIds: [],
      recentEntries: [],
      updatedAt: nowTimestamp(this.timeZone),
      timeZone: this.timeZone
    });
  }

  async requireBank(bankId) {
    const stored = await this.repository.readBank(bankId);
    if (stored) {
      return stored;
    }

    const definition = this.defaultDefinitions.get(bankId) ?? getDefaultMemoryBankDefinition(bankId);
    if (!definition) {
      throw new Error(`Memory bank "${bankId}" is not defined.`);
    }

    return MemoryBankSchema.parse({
      definition,
      entries: [],
      updatedAt: nowTimestamp(this.timeZone)
    });
  }

  async writeBank(bank, options = {}) {
    const validated = MemoryBankSchema.parse(bank);
    await this.repository.writeBank(validated);
    if (options.snapshot ?? this.snapshotOnWrite) {
      await this.repository.writeSnapshot(validated.definition.bankId, validated, {
        savedAt: validated.updatedAt,
        reason: options.reason
      });
    }
    return validated;
  }

  async loadBankSummaries(session) {
    const storedBankIds = await this.repository.listStoredBankIds();
    const bankIds = uniqueStrings([
      ...this.defaultDefinitions.keys(),
      ...(session.bankIds ?? []),
      ...storedBankIds
    ]);
    const summaries = [];

    for (const bankId of bankIds) {
      const bank = await this.requireBank(bankId);
      summaries.push(buildBankSummary(bank, session.activeBankId === bankId));
    }

    return summaries.sort((left, right) => left.bankId.localeCompare(right.bankId));
  }

  async updateSession(session, updates = {}) {
    const nextSession = MemoryBankSessionSchema.parse({
      ...session,
      ...(updates.activeBankId !== undefined ? { activeBankId: updates.activeBankId } : {}),
      bankIds: updates.bankIds ?? session.bankIds,
      recentEntries: updates.recentEntryRef
        ? mergeRecentEntryRefs(session.recentEntries, updates.recentEntryRef)
        : updates.recentEntries ?? session.recentEntries,
      updatedAt: nowTimestamp(this.timeZone),
      timeZone: this.timeZone
    });

    await this.repository.writeSession(nextSession);
    return nextSession;
  }

  async resolveRecentEntries(entryRefs) {
    const results = [];
    for (const ref of entryRefs ?? []) {
      const bank = await this.requireBank(ref.bankId);
      const entry = bank.entries.find((item) => item.entryId === ref.entryId);
      if (!entry) {
        continue;
      }
      results.push(buildEntryHit(entry, 1, ["Recent memory-bank access"]));
    }
    return results;
  }

  async resolveLinkedEntries(links) {
    const results = [];
    for (const link of links ?? []) {
      const bank = await this.requireBank(link.targetBankId);
      const entry = bank.entries.find((item) => item.entryId === link.targetEntryId);
      if (!entry) {
        continue;
      }
      results.push({
        ...buildEntryDetail(entry),
        relation: link.relation,
        ...(link.note ? { relationNote: link.note } : {})
      });
    }
    return results;
  }

  async searchRecentEntries(input, session, limit) {
    const bankFilter = input.bankId ? new Set([input.bankId]) : null;
    const recentEntries = await this.resolveRecentEntries(session.recentEntries);
    return recentEntries
      .filter((entry) => bankFilter ? bankFilter.has(entry.bankId) : true)
      .slice(0, limit);
  }

  async searchLinkedEntries(input, session, limit) {
    const source = await this.readEntry({
      bankId: input.bankId,
      entryId: input.entryId,
      rememberBank: false
    }, {
      sessionId: session.sessionId
    });

    return source.relatedEntries
      .filter((entry) => input.relation ? entry.relation === input.relation : true)
      .slice(0, limit)
      .map((entry) => MemorySearchHitSchema.parse({
        bankId: entry.bankId,
        entryId: entry.entryId,
        title: entry.title,
        summary: entry.summary,
        importance: entry.importance,
        tags: entry.tags,
        entities: entry.entities,
        score: 1,
        reasons: [`Linked from ${input.entryId}`]
      }));
  }

  async searchHybridEntriesV1(input, session, limit) {
    const config = this.searchConfig.v1;
    const bankIds = input.bankId
      ? [input.bankId]
      : input.bankIds && input.bankIds.length > 0
        ? uniqueStrings(input.bankIds)
        : uniqueStrings([
            ...this.defaultDefinitions.keys(),
            ...(await this.repository.listStoredBankIds()),
            ...(session.bankIds ?? [])
          ]);
    const queryText = typeof input.query === "string" ? input.query.trim() : "";
    const tagFilters = uniqueStrings(input.tags).map(normalizeMemoryText);
    const entityFilters = uniqueStrings(input.entities).map(normalizeMemoryText);
    const importanceAtLeast = input.importanceAtLeast ?? 1;

    if (queryText.length === 0) {
      throw new Error("memory.search_entries in hybrid mode requires a non-empty query when memory.search.engine is v1.");
    }

    if (config.embeddings?.enabled !== true || !this.embeddingsClient) {
      throw new Error(
        "memory.search_entries in hybrid mode requires vector embeddings. Configure memory.search.v1.embeddings.enabled=true and provide credentials."
      );
    }

    const candidates = [];
    for (const bankId of bankIds) {
      const bank = await this.requireBank(bankId);
      for (const entry of bank.entries) {
        if (entry.importance < importanceAtLeast) {
          continue;
        }

        if (tagFilters.length > 0) {
          const entryTags = entry.tags.map(normalizeMemoryText);
          if (!tagFilters.some((tag) => entryTags.includes(tag))) {
            continue;
          }
        }

        if (entityFilters.length > 0) {
          const entryEntities = entry.entities.map(normalizeMemoryText);
          if (!entityFilters.some((entity) => entryEntities.includes(entity))) {
            continue;
          }
        }

        candidates.push(entry);
      }
    }

    if (candidates.length === 0) {
      return [];
    }

    const ranked = await this.searchEngineV1.search(candidates, queryText, {
      limit
    });

    return ranked.map((item) => buildEntryHit(item.entry, item.score, item.reasons));
  }
}

function deriveMemoryDirFromRepository(repository, projectRoot) {
  if (!repository || typeof repository !== "object") {
    return ".memory";
  }
  if (!projectRoot || typeof projectRoot !== "string") {
    return ".memory";
  }

  const baseDir = typeof repository.baseDir === "string" ? repository.baseDir : null;
  if (!baseDir) {
    return ".memory";
  }

  try {
    const root = resolvePath(projectRoot);
    const rel = relative(root, baseDir);
    return rel && rel.length > 0 ? rel : ".memory";
  } catch {
    return ".memory";
  }
}

export function buildMemoryBankContextXml(context) {
  const root = create().ele("memory_bank_context");
  root.ele("summary").txt(context.summary).up();

  const sessionElement = root.ele("session");
  sessionElement.att("id", context.session.sessionId);
  sessionElement.att("updated_at", context.session.updatedAt);
  sessionElement.att("time_zone", context.session.timeZone ?? DEFAULT_TIME_ZONE);
  if (context.session.activeBankId) {
    sessionElement.ele("active_bank_id").txt(context.session.activeBankId).up();
  }
  const bankIdsElement = sessionElement.ele("bank_ids");
  for (const bankId of context.session.bankIds ?? []) {
    bankIdsElement.ele("item").txt(bankId).up();
  }
  bankIdsElement.up();
  sessionElement.up();

  const banksElement = root.ele("banks");
  for (const bank of context.banks ?? []) {
    const bankElement = banksElement.ele("item");
    appendObject(bankElement, bank);
  }
  banksElement.up();

  if (context.activeBank) {
    const activeBankElement = root.ele("active_bank");
    appendObject(activeBankElement, context.activeBank);
    activeBankElement.up();
  }

  const recentEntriesElement = root.ele("recent_entries");
  for (const entry of context.recentEntries ?? []) {
    const entryElement = recentEntriesElement.ele("item");
    appendObject(entryElement, entry);
  }
  recentEntriesElement.up();

  return root.end({ prettyPrint: true, headless: true });
}

function buildBankSummary(bank, isActive) {
  return {
    bankId: bank.definition.bankId,
    title: bank.definition.title,
    description: bank.definition.description,
    kind: bank.definition.kind,
    stats: buildBankStats(bank.entries),
    isActive,
    focusAreas: [...bank.definition.focusAreas],
    writeGuidance: [...bank.definition.writeGuidance],
    retrievalGuidance: [...bank.definition.retrievalGuidance],
    keywords: [...bank.definition.keywords],
    routingProfile: structuredClone(bank.definition.routingProfile ?? {})
  };
}

function buildBankStats(entries) {
  const tags = new Set();
  const entities = new Set();
  let linkCount = 0;

  for (const entry of entries) {
    for (const tag of entry.tags) {
      tags.add(tag);
    }
    for (const entity of entry.entities) {
      entities.add(entity);
    }
    linkCount += entry.links.length;
  }

  const sortedByUpdatedAt = [...entries].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  return {
    entryCount: entries.length,
    importantEntryCount: entries.filter((entry) => entry.importance >= 4).length,
    tagCount: tags.size,
    entityCount: entities.size,
    linkCount,
    ...(sortedByUpdatedAt[0]?.updatedAt ? { recentUpdatedAt: sortedByUpdatedAt[0].updatedAt } : {})
  };
}

function buildGlobalStats(bankSummaries) {
  return MemoryGlobalStatsSchema.parse({
    bankCount: bankSummaries.length,
    entryCount: bankSummaries.reduce((sum, bank) => sum + bank.stats.entryCount, 0),
    importantEntryCount: bankSummaries.reduce((sum, bank) => sum + bank.stats.importantEntryCount, 0),
    tagCount: bankSummaries.reduce((sum, bank) => sum + bank.stats.tagCount, 0),
    entityCount: bankSummaries.reduce((sum, bank) => sum + bank.stats.entityCount, 0),
    linkCount: bankSummaries.reduce((sum, bank) => sum + bank.stats.linkCount, 0)
  });
}

function buildEntryHit(entry, score, reasons) {
  return MemorySearchHitSchema.parse({
    bankId: entry.bankId,
    entryId: entry.entryId,
    title: entry.title,
    summary: entry.summary,
    importance: entry.importance,
    tags: [...entry.tags],
    entities: [...entry.entities],
    score,
    reasons
  });
}

function buildEntryDetail(entry) {
  return {
    entryId: entry.entryId,
    bankId: entry.bankId,
    title: entry.title,
    summary: entry.summary,
    ...(entry.content ? { content: entry.content } : {}),
    importance: entry.importance,
    tags: [...entry.tags],
    entities: [...entry.entities],
    aliases: [...entry.aliases],
    links: entry.links.map((link) => ({
      targetBankId: link.targetBankId,
      targetEntryId: link.targetEntryId,
      relation: link.relation,
      ...(link.note ? { note: link.note } : {})
    })),
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt
  };
}

function buildMemoryEntryId(title, timestamp) {
  return `${slugifyMemoryToken(title)}_${formatZonedTimestampToken(timestamp)}`;
}

function normalizeMemorySearchConfig(value) {
  const input = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const configuredEngine = input.engine;
  if (configuredEngine !== undefined && configuredEngine !== "v1") {
    throw new Error(`Unsupported memory.search.engine "${configuredEngine}". Expected "v1".`);
  }
  const v1 = input.v1 && typeof input.v1 === "object" && !Array.isArray(input.v1) ? input.v1 : {};

  return {
    engine: "v1",
    v1: {
      candidates: {
        maxCandidates: Number.isInteger(v1?.candidates?.maxCandidates) ? v1.candidates.maxCandidates : 60,
        maxRerankCandidates: Number.isInteger(v1?.candidates?.maxRerankCandidates) ? v1.candidates.maxRerankCandidates : 24
      },
      embeddings: {
        enabled: v1?.embeddings?.enabled === true,
        model: typeof v1?.embeddings?.model === "string" ? v1.embeddings.model : "",
        batchSize: Number.isInteger(v1?.embeddings?.batchSize) ? v1.embeddings.batchSize : 32,
        cache: {
          enabled: v1?.embeddings?.cache?.enabled !== false
        }
      },
      rerank: {
        enabled: v1?.rerank?.enabled === true,
        model: typeof v1?.rerank?.model === "string" ? v1.rerank.model : "",
        maxDocuments: Number.isInteger(v1?.rerank?.maxDocuments) ? v1.rerank.maxDocuments : 24
      }
    }
  };
}

function appendEntryLink(bank, entryId, link, updatedAt) {
  return MemoryBankSchema.parse({
    definition: bank.definition,
    entries: bank.entries.map((entry) => {
      if (entry.entryId !== entryId) {
        return entry;
      }

      const nextLinks = dedupeLinks([...entry.links, MemoryEntryLinkSchema.parse(link)]);
      return MemoryEntrySchema.parse({
        ...entry,
        links: nextLinks,
        updatedAt
      });
    }),
    updatedAt
  });
}

function dedupeLinks(links) {
  const seen = new Set();
  return links.filter((link) => {
    const key = `${link.targetBankId}::${link.targetEntryId}::${link.relation}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

function mergeRecentEntryRefs(existingRefs, nextRef) {
  const merged = [
    nextRef,
    ...(existingRefs ?? []).filter((ref) => !(ref.bankId === nextRef.bankId && ref.entryId === nextRef.entryId))
  ];
  return merged.slice(0, DEFAULT_RECENT_ENTRY_LIMIT);
}

function appendObject(element, value) {
  for (const [key, childValue] of Object.entries(value ?? {})) {
    if (childValue === undefined) {
      continue;
    }

    if (Array.isArray(childValue)) {
      const arrayElement = element.ele(key);
      for (const item of childValue) {
        if (item && typeof item === "object") {
          appendObject(arrayElement.ele("item"), item);
        } else {
          arrayElement.ele("item").txt(String(item)).up();
        }
      }
      arrayElement.up();
      continue;
    }

    if (childValue && typeof childValue === "object") {
      appendObject(element.ele(key), childValue);
      continue;
    }

    element.ele(key).txt(String(childValue)).up();
  }
}

function buildMemoryBankSummaryText(session, banks, activeBank, recentEntries) {
  const bankSummary = banks.length > 0
    ? `Memory banks: ${banks.map((bank) => bank.bankId).join(", ")}.`
    : "Memory banks: none.";
  const activeBankSummary = activeBank
    ? `Active memory bank: ${activeBank.bankId} with ${activeBank.stats.entryCount} entries.`
    : "No active memory bank is selected.";
  const recentSummary = recentEntries.length > 0
    ? `Recent memory entries: ${recentEntries.map((entry) => `${entry.bankId}/${entry.entryId}`).join(", ")}.`
    : "Recent memory entries: none.";

  return [
    `Shared memory-bank session "${session.sessionId}".`,
    bankSummary,
    activeBankSummary,
    recentSummary
  ].join(" ");
}

function nowTimestamp(timeZone) {
  return formatZonedTimestamp(Date.now(), timeZone);
}
