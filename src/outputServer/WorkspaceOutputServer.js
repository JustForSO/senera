import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { resolve } from "node:path";

import { isMissingFileError } from "../shared/FileSystem.js";
import {
  buildOutputServerOrigin,
  DEFAULT_OUTPUT_RUNTIME,
  normalizeRoutePath,
  OUTPUT_SERVER_PATHS,
  parseArtifactFileToken,
  resolveOutputServerConfig,
  splitPathSegments,
  startsWithPathSegments
} from "../shared/OutputRuntime.js";
import { loadRuntimeConfig } from "../shared/RuntimeConfig.js";
import { resolveWorkspacePath } from "../shared/WorkspacePaths.js";
import { readStoredArtifactRecord } from "../pluginRegistry/ArtifactStore.js";

export class WorkspaceOutputServer {
  constructor(options = {}) {
    const projectRoot = resolve(options.projectRoot ?? process.cwd());
    const runtimeConfig = loadRuntimeConfig(projectRoot);

    this.projectRoot = projectRoot;
    this.outputsDir = resolveWorkspacePath(projectRoot, options.outputsDir ?? runtimeConfig.outputsDir ?? DEFAULT_OUTPUT_RUNTIME.outputsDir);
    this.serverConfig = resolveOutputServerConfig({
      ...runtimeConfig.server,
      ...options
    });
    this.server = null;
  }

  async start() {
    if (this.server) {
      return this.getPublicConfig();
    }

    this.server = createServer((request, response) => {
      void this.handleRequest(request, response);
    });

    await new Promise((resolvePromise, rejectPromise) => {
      this.server.once("error", rejectPromise);
      this.server.listen(this.serverConfig.port, this.serverConfig.host, resolvePromise);
    });

    const address = this.server.address();
    const port = typeof address === "object" && address ? address.port : this.serverConfig.port;
    this.serverConfig = resolveOutputServerConfig({
      ...this.serverConfig,
      port,
      origin: buildOutputServerOrigin({ host: this.serverConfig.host, port })
    });

    return this.getPublicConfig();
  }

  async stop() {
    if (!this.server) {
      return;
    }

    const server = this.server;
    this.server = null;
    await new Promise((resolvePromise, rejectPromise) => {
      server.close((error) => {
        if (error) {
          rejectPromise(error);
          return;
        }
        resolvePromise();
      });
    });
  }

  getPublicConfig() {
    return {
      host: this.serverConfig.host,
      port: this.serverConfig.port,
      origin: this.serverConfig.origin,
      routePath: this.serverConfig.routePath
    };
  }

  async handleRequest(request, response) {
    try {
      const requestUrl = new URL(request.url ?? "/", this.serverConfig.origin);
      const pathname = requestUrl.pathname;

      if (pathname === OUTPUT_SERVER_PATHS.health) {
        writeJson(response, 200, {
          ok: true,
          routePath: this.serverConfig.routePath,
          origin: this.serverConfig.origin
        });
        return;
      }

      const routeMatch = resolveArtifactRoute(pathname, this.serverConfig.routePath);
      if (!routeMatch) {
        writeJson(response, 404, {
          ok: false,
          error: `No route for ${pathname}.`
        });
        return;
      }

      const artifactRecord = await readStoredArtifactRecord(this.outputsDir, routeMatch.artifactId);
      if (artifactRecord.storage.extension !== routeMatch.extension) {
        writeJson(response, 404, {
          ok: false,
          error: `Artifact extension mismatch for ${routeMatch.artifactId}.`
        });
        return;
      }

      const absoluteArtifactPath = resolve(this.outputsDir, artifactRecord.storage.relativePath);
      const fileStats = await stat(absoluteArtifactPath);

      response.writeHead(200, {
        "Content-Type": artifactRecord.mime,
        "Content-Length": String(fileStats.size),
        "Cache-Control": "no-store",
        "X-Artifact-Id": artifactRecord.id,
        "X-Plugin-Name": artifactRecord.pluginName
      });

      createReadStream(absoluteArtifactPath).pipe(response);
    } catch (error) {
      if (isMissingFileError(error)) {
        writeJson(response, 404, {
          ok: false,
          error: "Artifact not found."
        });
        return;
      }

      writeJson(response, 500, {
        ok: false,
        error: error instanceof Error ? error.message : "Unknown artifact server error."
      });
    }
  }
}

function resolveArtifactRoute(pathname, routePath) {
  const routeSegments = splitPathSegments(normalizeRoutePath(routePath));
  const pathSegments = splitPathSegments(pathname);

  if (!startsWithPathSegments(pathSegments, routeSegments)) {
    return null;
  }

  if (pathSegments.length === routeSegments.length + 1) {
    const parsedToken = parseArtifactFileToken(pathSegments.at(-1));
    return parsedToken
      ? {
          artifactId: parsedToken.artifactId,
          extension: parsedToken.extension
        }
      : null;
  }

  return null;
}

function writeJson(response, statusCode, value) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(`${JSON.stringify(value, null, 2)}\n`);
}
