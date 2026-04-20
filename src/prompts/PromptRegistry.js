import { resolve } from "node:path";

import { Liquid } from "liquidjs";

import { loadRuntimeConfig } from "../shared/RuntimeConfig.js";
import { resolveWorkspacePath } from "../shared/WorkspacePaths.js";
import {
  DEFAULT_PROMPTS_DIR,
  DEFAULT_PROMPT_STRICT_VARIABLES
} from "./PromptConstants.js";

const promptRegistryCache = new Map();

export class PromptRegistry {
  constructor(options = {}) {
    const normalizedOptions = normalizePromptRegistryOptions(options);

    this.projectRoot = normalizedOptions.projectRoot;
    this.promptsDir = normalizedOptions.promptsDir;
    this.roots = normalizedOptions.roots;
    this.strictVariables = normalizedOptions.strictVariables;
    this.engine = createLiquidEngine(normalizedOptions);
  }

  render(templatePath, context = {}, options = {}) {
    const rendered = this.engine.renderFileSync(templatePath, context);
    return normalizeTemplateOutput(rendered, options);
  }

  renderString(templateSource, context = {}, options = {}) {
    const rendered = this.engine.parseAndRenderSync(templateSource, context);
    return normalizeTemplateOutput(rendered, options);
  }
}

export function loadPromptRegistry(options = {}) {
  const normalizedOptions = normalizePromptRegistryOptions(options);
  const cacheKey = buildCacheKey(normalizedOptions);

  if (!promptRegistryCache.has(cacheKey)) {
    promptRegistryCache.set(cacheKey, new PromptRegistry(normalizedOptions));
  }

  return promptRegistryCache.get(cacheKey);
}

export function renderPromptTemplate(templatePath, context = {}, options = {}) {
  return loadPromptRegistry(options).render(templatePath, context, options);
}

function normalizePromptRegistryOptions(options) {
  const projectRoot = resolve(options.projectRoot ?? process.cwd());
  const runtimeConfig = loadRuntimeConfig(projectRoot);
  const promptsDir = resolveWorkspacePath(
    projectRoot,
    options.promptsDir ?? runtimeConfig.prompts.dir ?? DEFAULT_PROMPTS_DIR
  );
  const roots = normalizePromptRoots(projectRoot, [
    ...(options.roots ?? []),
    promptsDir
  ]);
  const strictVariables = options.strictVariables
    ?? runtimeConfig.prompts.strictVariables
    ?? DEFAULT_PROMPT_STRICT_VARIABLES;

  return {
    projectRoot,
    promptsDir,
    roots,
    strictVariables
  };
}

function normalizePromptRoots(projectRoot, roots) {
  const normalizedRoots = [];
  const seen = new Set();

  for (const rootPath of roots) {
    const absoluteRoot = normalizePromptRootPath(projectRoot, rootPath);
    if (seen.has(absoluteRoot)) {
      continue;
    }

    seen.add(absoluteRoot);
    normalizedRoots.push(absoluteRoot);
  }

  return normalizedRoots;
}

function normalizePromptRootPath(projectRoot, rootPath) {
  if (typeof rootPath !== "string" || rootPath.length === 0) {
    throw new Error("Prompt root paths must be non-empty strings.");
  }

  const absoluteCandidate = resolve(rootPath);
  const workspaceRelativePath = absoluteCandidate.startsWith(resolve(projectRoot))
    ? absoluteCandidate.slice(resolve(projectRoot).length).replace(/^\\+/, "")
    : rootPath;

  return resolveWorkspacePath(projectRoot, workspaceRelativePath);
}

function createLiquidEngine(options) {
  const engine = new Liquid({
    root: options.roots,
    partials: options.roots,
    layouts: options.roots,
    extname: ".md.liquid",
    cache: true,
    ownPropertyOnly: true,
    strictFilters: true,
    strictVariables: options.strictVariables
  });

  registerDefaultFilters(engine);
  return engine;
}

function registerDefaultFilters(engine) {
  engine.registerFilter("json", (value, spaces = 2) =>
    JSON.stringify(value, null, normalizeJsonIndent(spaces))
  );
  engine.registerFilter("joinLines", (value) => {
    if (Array.isArray(value)) {
      return value.join("\n");
    }

    if (value == null) {
      return "";
    }

    return String(value);
  });
}

function normalizeJsonIndent(value) {
  const parsed = Number(value);

  if (!Number.isFinite(parsed) || parsed < 0) {
    return 2;
  }

  return Math.floor(parsed);
}

function normalizeTemplateOutput(value, options) {
  const normalized = String(value).replace(/\r\n/g, "\n");
  return options.trim === false ? normalized : normalized.trim();
}

function buildCacheKey(options) {
  return [
    options.projectRoot,
    options.promptsDir,
    options.roots.join("|"),
    String(options.strictVariables)
  ].join("::");
}
