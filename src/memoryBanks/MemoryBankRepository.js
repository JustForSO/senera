import { readdir } from "node:fs/promises";
import { join } from "node:path";

import { DEFAULT_TIME_ZONE, formatZonedTimestamp, formatZonedTimestampToken } from "../shared/DateTime.js";
import { isMissingFileError, readOptionalJson, writeJsonFile } from "../shared/FileSystem.js";
import { resolveWorkspacePath } from "../shared/WorkspacePaths.js";
import {
  MemoryBankSchema,
  MemoryBankSessionSchema,
  MemoryBankSnapshotSchema
} from "./MemoryBankSchemas.js";

export class MemoryBankRepository {
  constructor(options) {
    this.projectRoot = options.projectRoot;
    this.baseDir = resolveWorkspacePath(options.projectRoot, options.memoryDir ?? ".memory");
    this.timeZone = options.timeZone ?? DEFAULT_TIME_ZONE;
  }

  async listStoredBankIds() {
    try {
      const entries = await readdir(this.getBanksDirectory(), { withFileTypes: true });
      return entries
        .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
        .map((entry) => decodePathSegment(entry.name.slice(0, -5)))
        .sort((left, right) => left.localeCompare(right));
    } catch (error) {
      if (isMissingFileError(error)) {
        return [];
      }
      throw error;
    }
  }

  async readBank(bankId) {
    const raw = await readOptionalJson(this.getBankPath(bankId));
    return raw ? MemoryBankSchema.parse(raw) : null;
  }

  async writeBank(bank) {
    const validated = MemoryBankSchema.parse(bank);
    await writeJsonFile(this.getBankPath(validated.definition.bankId), validated);
    return validated;
  }

  async readSession(sessionId) {
    const raw = await readOptionalJson(this.getSessionPath(sessionId));
    return raw ? MemoryBankSessionSchema.parse(raw) : null;
  }

  async writeSession(session) {
    const validated = MemoryBankSessionSchema.parse(session);
    await writeJsonFile(this.getSessionPath(validated.sessionId), validated);
    return validated;
  }

  async writeSnapshot(bankId, bank, options = {}) {
    const savedAt = options.savedAt ?? createSavedAtTimestamp(this.timeZone);
    const snapshot = MemoryBankSnapshotSchema.parse({
      snapshotId: options.snapshotId ?? createSnapshotId(savedAt, this.timeZone),
      bankId,
      savedAt,
      ...(options.reason ? { reason: options.reason } : {}),
      bank: MemoryBankSchema.parse(bank)
    });

    await writeJsonFile(this.getSnapshotPath(bankId, snapshot.snapshotId), snapshot);
    return snapshot;
  }

  getBanksDirectory() {
    return join(this.baseDir, "banks");
  }

  getSessionsDirectory() {
    return join(this.baseDir, "bankSessions");
  }

  getSnapshotsDirectory(bankId) {
    return join(this.baseDir, "bankSnapshots", encodePathSegment(bankId));
  }

  getBankPath(bankId) {
    return join(this.getBanksDirectory(), `${encodePathSegment(bankId)}.json`);
  }

  getSessionPath(sessionId) {
    return join(this.getSessionsDirectory(), `${encodePathSegment(sessionId)}.json`);
  }

  getSnapshotPath(bankId, snapshotId) {
    return join(this.getSnapshotsDirectory(bankId), `${encodePathSegment(snapshotId)}.json`);
  }
}

function encodePathSegment(value) {
  return encodeURIComponent(value);
}

function decodePathSegment(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function createSnapshotId(savedAt, timeZone) {
  return formatZonedTimestampToken(savedAt ?? Date.now(), timeZone);
}

function createSavedAtTimestamp(timeZone) {
  return formatZonedTimestamp(Date.now(), timeZone);
}
