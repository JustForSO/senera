import assert from "node:assert/strict";

import {
  buildRepairXml,
  buildRuntimeSystemPromptLayers,
  buildRuntimeSystemPromptStack,
  loadConfiguredPromptManifest,
  loadPluginRegistry,
  loadPromptRegistry,
  PROMPT_MANIFEST_PATHS
} from "../src/index.js";

async function runCase(name, fn) {
  try {
    await fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    throw error;
  }
}

const projectRoot = process.cwd();

await runCase("loads prompt manifests for the layered runtime spec", async () => {
  const manifest = loadConfiguredPromptManifest(PROMPT_MANIFEST_PATHS.runtimeSystemCore, {
    projectRoot
  });

  assert.equal(manifest.kind, "system");
  assert.equal(manifest.templateFile, "Template.md.liquid");
  assert.equal(manifest.contentType, "markdown");
});

await runCase("builds layered system prompts with candidate plugin skills", async () => {
  const registry = await loadPluginRegistry({
    projectRoot
  });

  const stack = buildRuntimeSystemPromptStack(
    registry.buildSystemPromptContext({
      candidateToolNames: ["drawing.generate"]
    }),
    {
      projectRoot
    }
  );

  assert.deepEqual(
    stack.layers.map((layer) => layer.id),
    ["system_core", "runtime_context", "tool_catalog", "candidate_tool_skills"]
  );
  assert.match(stack.prompt, /local XML tool runtime/);
  assert.match(stack.prompt, /drawing\.generate/);
  assert.match(stack.prompt, /Available Tools/);
  assert.match(stack.prompt, /External Plugins/);
  assert.match(stack.prompt, /intent:/);
  assert.match(stack.prompt, /required inputs: prompt/);
  assert.match(stack.prompt, /Common mistakes:/);
  assert.match(stack.prompt, /<steps>abc<\/steps>/);
  assert.match(stack.prompt, /<tool_calls>/);
  assert.match(stack.prompt, /Shared Structured Memory/);
  assert.match(stack.prompt, /# Candidate Tool Skills/);
  assert.match(stack.prompt, /# Skill: drawing\.generate/);
  assert.match(stack.prompt, /typed inputs:/);
  assert.match(stack.prompt, /## Input Signature/);
  assert.match(stack.prompt, /type Input =/);
});

await runCase("omits the candidate skill layer when no narrowed plugin set is injected", async () => {
  const registry = await loadPluginRegistry({
    projectRoot
  });

  const layers = buildRuntimeSystemPromptLayers(
    registry.buildSystemPromptContext(),
    {
      projectRoot
    }
  );

  assert.deepEqual(
    layers.map((layer) => layer.id),
    ["system_core", "runtime_context", "tool_catalog"]
  );
});

await runCase("fails fast when a prompt template references a missing variable", async () => {
  const registry = loadPromptRegistry({
    projectRoot
  });

  assert.throws(
    () => registry.renderString("{{ missingValue }}"),
    /missingValue|undefined variable/i
  );
});

await runCase("uses the default repair hint prompt template when none is provided", async () => {
  const repairXml = buildRepairXml(
    {
      summary: "The XML could not be parsed.",
      issues: [
        {
          phase: "xml_syntax",
          code: "invalid_tag",
          message: "Unexpected closing tag.",
          line: 4,
          column: 9
        }
      ]
    },
    {
      projectRoot
    }
  );

  assert.match(repairXml, /Rewrite the previous response only\./);
  assert.match(repairXml, /Keep the same intent\./);
  assert.match(repairXml, /Return exactly one corrected output\./);
  assert.match(repairXml, /Change as little as possible while fixing every reported issue\./);
});

console.log("All prompt registry checks passed.");
