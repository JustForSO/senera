import { join } from "node:path";

import { readOptionalJson, writeJsonFile } from "../../shared/FileSystem.js";
import { resolveWorkspacePath } from "../../shared/WorkspacePaths.js";

const DEFAULT_TOOL_EMBEDDINGS_FILE = "toolEmbeddings.json";

export class ToolEmbeddingsRepository {
  constructor(options) {
    this.projectRoot = options.projectRoot;
    this.baseDir = resolveWorkspacePath(options.projectRoot, options.memoryDir ?? ".memory");
    this.fileName = typeof options.fileName === "string" && options.fileName.trim().length > 0
      ? options.fileName.trim()
      : DEFAULT_TOOL_EMBEDDINGS_FILE;
  }

  async readEmbeddings() {
    return await readOptionalJson(this.getEmbeddingsPath());
  }

  async writeEmbeddings(payload) {
    await writeJsonFile(this.getEmbeddingsPath(), payload);
    return payload;
  }

  getEmbeddingsDirectory() {
    return join(this.baseDir, "toolSearch");
  }

  getEmbeddingsPath() {
    return join(this.getEmbeddingsDirectory(), this.fileName);
  }
}

