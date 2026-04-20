import { readFileSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve } from "node:path";

import parseJson from "json-parse-even-better-errors";

import { loadRuntimeConfig } from "../shared/RuntimeConfig.js";
import { resolveWorkspacePath } from "../shared/WorkspacePaths.js";
import { DEFAULT_PROMPTS_DIR } from "./PromptConstants.js";
import { loadPromptRegistry } from "./PromptRegistry.js";
import { promptManifestSchema } from "./PromptSchemas.js";

const promptManifestCache = new Map();

export function loadConfiguredPromptManifest(manifestPath, options = {}) {
  return loadPromptManifest(resolveConfiguredPromptManifestPath(manifestPath, options), options);
}

export function loadPromptManifest(manifestPath, options = {}) {
  const projectRoot = resolve(options.projectRoot ?? process.cwd());
  const absoluteManifestPath = resolvePromptManifestPath(manifestPath, options);
  const cacheKey = `${projectRoot}::${absoluteManifestPath}`;

  if (!promptManifestCache.has(cacheKey)) {
    const manifest = promptManifestSchema.parse(parseJson(readFileSync(absoluteManifestPath, "utf8")));
    promptManifestCache.set(cacheKey, {
      ...manifest,
      absolutePath: absoluteManifestPath,
      sourceDir: dirname(absoluteManifestPath)
    });
  }

  return promptManifestCache.get(cacheKey);
}

export function renderConfiguredPromptManifest(manifestPath, context = {}, options = {}) {
  return renderLoadedPromptManifest(loadConfiguredPromptManifest(manifestPath, options), context, options);
}

export function renderPromptManifest(manifestPath, context = {}, options = {}) {
  return renderLoadedPromptManifest(loadPromptManifest(manifestPath, options), context, options);
}

export function resolveConfiguredPromptsDir(options = {}) {
  const projectRoot = resolve(options.projectRoot ?? process.cwd());
  const runtimeConfig = loadRuntimeConfig(projectRoot);
  return resolveWorkspacePath(
    projectRoot,
    options.promptsDir ?? runtimeConfig.prompts.dir ?? DEFAULT_PROMPTS_DIR
  );
}

export function resolveConfiguredPromptManifestPath(manifestPath, options = {}) {
  return resolvePromptManifestPath(manifestPath, {
    ...options,
    baseDir: resolveConfiguredPromptsDir(options)
  });
}

export function resolvePromptManifestPath(manifestPath, options = {}) {
  const projectRoot = resolve(options.projectRoot ?? process.cwd());
  const baseDir = resolve(options.baseDir ?? projectRoot);

  if (isAbsolute(manifestPath)) {
    return ensureWorkspacePath(projectRoot, manifestPath);
  }

  return ensureWorkspacePath(projectRoot, resolve(baseDir, manifestPath));
}

function renderLoadedPromptManifest(manifest, context, options) {
  const registry = loadPromptRegistry({
    ...options,
    roots: [manifest.sourceDir, ...(options.roots ?? [])],
    strictVariables: manifest.strictVariables ?? options.strictVariables
  });

  return registry.render(manifest.templateFile, context, {
    trim: manifest.trim
  });
}

function ensureWorkspacePath(projectRoot, targetPath) {
  const absoluteProjectRoot = resolve(projectRoot);
  const absoluteTargetPath = resolve(targetPath);
  const relativePath = relative(absoluteProjectRoot, absoluteTargetPath);
  return resolveWorkspacePath(absoluteProjectRoot, relativePath === "" ? "." : relativePath);
}
