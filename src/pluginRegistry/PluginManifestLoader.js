import { join } from "node:path";

import { z } from "zod";

import { compileJsonSchema } from "../jsonSchema/JsonSchemaCompiler.js";
import { buildPluginSkillPrompt } from "../prompts/index.js";
import { readOptionalJson, readRequiredJson } from "../shared/FileSystem.js";
import { buildProcessOverrides, loadPluginEnvironment } from "./PluginEnvironment.js";
import { buildPluginSkillPromptContext } from "./PluginPromptContext.js";
import { DEFAULT_PLUGIN_FILE_NAMES } from "./PluginRegistryConstants.js";
import { pluginManifestSchema } from "./PluginSchemas.js";

const packageJsonSchema = z.record(z.string(), z.unknown());

export async function loadRegisteredPlugin(sourceDir, options = {}) {
  const manifest = await loadPluginManifest(sourceDir);
  const rawEnv = {
    ...(await loadPluginEnvironment(sourceDir)),
    ...buildProcessOverrides(manifest)
  };
  const validators = createPluginValidators(manifest);
  const config = validators.config.parse(rawEnv, `${manifest.name} config`);
  const rawPackageJson = await readOptionalJson(join(sourceDir, manifest.packageFile));
  const skillPrompt = join(sourceDir, manifest.skillPromptFile);
  const skillMarkdown = buildPluginSkillPrompt(
    skillPrompt,
    buildPluginSkillPromptContext(manifest),
    {
      projectRoot: options.projectRoot,
      roots: [sourceDir]
    }
  );

  return {
    name: manifest.name,
    title: manifest.title,
    description: manifest.description,
    sourceDir,
    skillMarkdown,
    skillPromptFile: skillPrompt,
    packageJson: rawPackageJson ? packageJsonSchema.parse(rawPackageJson) : null,
    config,
    rawEnv,
    manifest,
    validators
  };
}

async function loadPluginManifest(sourceDir) {
  const manifestPath = join(sourceDir, DEFAULT_PLUGIN_FILE_NAMES.manifest);
  return pluginManifestSchema.parse(await readRequiredJson(manifestPath));
}

function createPluginValidators(manifest) {
  return {
    config: compileJsonSchema(manifest.configSchema),
    input: compileJsonSchema(manifest.inputSchema),
    outputs: compileJsonSchema(manifest.outputsSchema)
  };
}
