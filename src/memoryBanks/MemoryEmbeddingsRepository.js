import { join } from "node:path";

import { readOptionalJson, writeJsonFile } from "../shared/FileSystem.js";
import { resolveWorkspacePath } from "../shared/WorkspacePaths.js";

export class MemoryEmbeddingsRepository {
  constructor(options) {
    this.projectRoot = options.projectRoot;
    this.baseDir = resolveWorkspacePath(options.projectRoot, options.memoryDir ?? ".memory");
  }

  async readBankEmbeddings(bankId) {
    return await readOptionalJson(this.getBankEmbeddingsPath(bankId));
  }

  async writeBankEmbeddings(bankId, payload) {
    await writeJsonFile(this.getBankEmbeddingsPath(bankId), payload);
    return payload;
  }

  getEmbeddingsDirectory() {
    return join(this.baseDir, "bankEmbeddings");
  }

  getBankEmbeddingsPath(bankId) {
    return join(this.getEmbeddingsDirectory(), `${encodePathSegment(bankId)}.json`);
  }
}

function encodePathSegment(value) {
  return encodeURIComponent(String(value ?? ""));
}
