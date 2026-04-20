import { randomUUID } from "node:crypto";
import { mkdir, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import mime from "mime-types";

import { DEFAULT_TIME_ZONE, formatZonedTimestamp } from "../shared/DateTime.js";
import { buildArtifactUrl, formatSizeMB, OUTPUT_DIRECTORY_NAMES } from "../shared/OutputRuntime.js";
import { readRequiredJson, writeJsonFile } from "../shared/FileSystem.js";
import { storedArtifactRecordSchema } from "./PluginSchemas.js";

const ARTIFACT_KIND_PREFIXES = Object.freeze({
  image: "img",
  document: "doc",
  text: "txt",
  json: "json",
  binary: "bin"
});

export class LocalArtifactStore {
  constructor(baseDir, outputServer, timeZone = DEFAULT_TIME_ZONE) {
    this.baseDir = baseDir;
    this.outputServer = outputServer;
    this.timeZone = timeZone;
  }

  async writeDrafts(plugin, drafts) {
    validateArtifactDrafts(plugin, drafts);

    const artifacts = [];
    for (const draft of drafts) {
      artifacts.push(await this.writeDraft(plugin, draft));
    }
    return artifacts;
  }

  async writeDraft(plugin, draft) {
    const artifactId = createArtifactId(draft.kind);
    const artifactNamespace = sanitizePathSegment(plugin.manifest.artifacts.namespace ?? plugin.name);
    const sanitizedExtension = sanitizeExtension(draft.extension);
    const relativePath = normalizeSlashes(
      join(OUTPUT_DIRECTORY_NAMES.artifacts, artifactNamespace, `${artifactId}.${sanitizedExtension}`)
    );
    const absolutePath = join(this.baseDir, relativePath);
    const content = draft.text
      ? Buffer.from(draft.text, "utf8")
      : Buffer.from(draft.binaryBase64 ?? "", "base64");

    await mkdir(dirname(absolutePath), { recursive: true });
    await writeFile(absolutePath, content);

    const fileStats = await stat(absolutePath);
    const resolvedMime = resolveArtifactMime(draft, sanitizedExtension);
    const createdAt = formatZonedTimestamp(fileStats.mtimeMs, this.timeZone);
    const artifact = {
      id: artifactId,
      kind: draft.kind,
      mime: resolvedMime,
      label: draft.label,
      url: buildArtifactUrl(this.outputServer, artifactId, sanitizedExtension),
      sizeMB: formatSizeMB(fileStats.size),
      pluginName: plugin.name,
      createdAt,
      timeZone: this.timeZone,
      metadata: draft.metadata
    };
    const record = storedArtifactRecordSchema.parse({
      ...artifact,
      storage: {
        relativePath,
        extension: sanitizedExtension
      }
    });

    await writeArtifactRecord(this.baseDir, record);
    return artifact;
  }
}

export async function readStoredArtifactRecord(baseDir, artifactId) {
  const recordPath = join(baseDir, OUTPUT_DIRECTORY_NAMES.records, `${artifactId}.json`);
  return storedArtifactRecordSchema.parse(await readRequiredJson(recordPath));
}

async function writeArtifactRecord(baseDir, record) {
  const recordPath = join(baseDir, OUTPUT_DIRECTORY_NAMES.records, `${record.id}.json`);
  await writeJsonFile(recordPath, record);
}

function resolveArtifactMime(draft, extension) {
  const inferredMime = mime.lookup(extension);
  if (typeof inferredMime === "string" && inferredMime.length > 0) {
    return inferredMime;
  }

  if (draft.mime) {
    return draft.mime;
  }

  return "application/octet-stream";
}

function validateArtifactDrafts(plugin, drafts) {
  const artifactPolicy = plugin.manifest.artifacts;

  if (!artifactPolicy.enabled) {
    if (drafts.length > 0) {
      throw new Error(`Plugin "${plugin.name}" returned artifact drafts but artifacts are disabled in plugin.json.`);
    }
    return;
  }

  if (artifactPolicy.maxCount && drafts.length > artifactPolicy.maxCount) {
    throw new Error(
      `Plugin "${plugin.name}" returned ${drafts.length} artifacts, exceeding maxCount ${artifactPolicy.maxCount}.`
    );
  }

  const allowedKinds = new Set(artifactPolicy.allowedKinds);
  for (const draft of drafts) {
    if (!allowedKinds.has(draft.kind)) {
      throw new Error(
        `Plugin "${plugin.name}" returned artifact kind "${draft.kind}" which is not declared in plugin.json.`
      );
    }
  }
}

function createArtifactId(kind) {
  const prefix = ARTIFACT_KIND_PREFIXES[kind] ?? "artifact";
  const randomPart = randomUUID().replaceAll("-", "").slice(0, 12);
  return `${prefix}_${randomPart}`;
}

function sanitizeExtension(extension) {
  return extension.replace(/[^a-zA-Z0-9]/g, "") || "dat";
}

function sanitizePathSegment(value) {
  return value.replace(/[^a-zA-Z0-9._-]/g, "-");
}

function normalizeSlashes(value) {
  return value.replaceAll("\\", "/");
}
