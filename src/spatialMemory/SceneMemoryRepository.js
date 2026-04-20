import { readdir } from "node:fs/promises";
import { join } from "node:path";

import { z } from "zod";

import { DEFAULT_TIME_ZONE, formatZonedTimestamp, formatZonedTimestampToken } from "../shared/DateTime.js";
import { isMissingFileError, readOptionalJson, writeJsonFile } from "../shared/FileSystem.js";
import { resolveWorkspacePath } from "../shared/WorkspacePaths.js";
import { SceneMemorySchema } from "./SpatialIr.js";

export const SceneMemorySessionSchema = z.object({
  sessionId: z.string().min(1),
  activeSceneId: z.string().min(1).optional(),
  focusObjectId: z.string().min(1).optional(),
  sceneIds: z.array(z.string().min(1)).default([]),
  updatedAt: z.string().min(1),
  timeZone: z.string().min(1).default(DEFAULT_TIME_ZONE)
});

export const SceneMemorySnapshotSchema = z.object({
  snapshotId: z.string().min(1),
  sceneId: z.string().min(1),
  savedAt: z.string().min(1),
  reason: z.string().min(1).optional(),
  memory: SceneMemorySchema
});

export class SceneMemoryRepository {
  constructor(options) {
    this.projectRoot = options.projectRoot;
    this.baseDir = resolveWorkspacePath(options.projectRoot, options.memoryDir ?? ".memory");
    this.timeZone = options.timeZone ?? DEFAULT_TIME_ZONE;
  }

  async listSceneIds() {
    try {
      const entries = await readdir(this.getScenesDirectory(), { withFileTypes: true });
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

  async readSession(sessionId) {
    const raw = await readOptionalJson(this.getSessionPath(sessionId));
    return raw ? SceneMemorySessionSchema.parse(raw) : null;
  }

  async writeSession(session) {
    const validated = SceneMemorySessionSchema.parse(session);
    await writeJsonFile(this.getSessionPath(validated.sessionId), validated);
    return validated;
  }

  async readScene(sceneId) {
    const raw = await readOptionalJson(this.getScenePath(sceneId));
    return raw ? SceneMemorySchema.parse(raw) : null;
  }

  async writeScene(sceneId, memory) {
    const validated = SceneMemorySchema.parse(memory);
    if (validated.scene.sceneId !== sceneId) {
      throw new Error(`Scene id mismatch. Expected "${sceneId}" but received "${validated.scene.sceneId}".`);
    }

    await writeJsonFile(this.getScenePath(sceneId), validated);
    return validated;
  }

  async writeSnapshot(sceneId, memory, options = {}) {
    const validatedMemory = SceneMemorySchema.parse(memory);
    const savedAt = options.savedAt ?? createSavedAtTimestamp(this.timeZone);
    const snapshot = SceneMemorySnapshotSchema.parse({
      snapshotId: options.snapshotId ?? createSnapshotId(savedAt, this.timeZone),
      sceneId,
      savedAt,
      ...(options.reason ? { reason: options.reason } : {}),
      memory: validatedMemory
    });

    await writeJsonFile(this.getSnapshotPath(sceneId, snapshot.snapshotId), snapshot);
    return snapshot;
  }

  getSessionsDirectory() {
    return join(this.baseDir, "sessions");
  }

  getScenesDirectory() {
    return join(this.baseDir, "scenes");
  }

  getSnapshotsDirectory(sceneId) {
    return join(this.baseDir, "snapshots", encodePathSegment(sceneId));
  }

  getSessionPath(sessionId) {
    return join(this.getSessionsDirectory(), `${encodePathSegment(sessionId)}.json`);
  }

  getScenePath(sceneId) {
    return join(this.getScenesDirectory(), `${encodePathSegment(sceneId)}.json`);
  }

  getSnapshotPath(sceneId, snapshotId) {
    return join(this.getSnapshotsDirectory(sceneId), `${encodePathSegment(snapshotId)}.json`);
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
