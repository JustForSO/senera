import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import { resolve } from "node:path";

import { DEFAULT_TIME_ZONE, loadPluginRegistry, WorkspaceOutputServer } from "../src/index.js";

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
const outputsDir = ".outputs/testRuntime";
const absoluteOutputsDir = resolve(projectRoot, outputsDir);
await rm(absoluteOutputsDir, { recursive: true, force: true });

const outputServer = new WorkspaceOutputServer({
  projectRoot,
  outputsDir,
  port: 0
});
const outputServerConfig = await outputServer.start();

try {
  await runCase("loads plugin registry, plugin metadata, artifact policies, and system prompt context", async () => {
    const registry = await loadPluginRegistry({
      projectRoot,
      outputsDir,
      outputServer: outputServerConfig
    });

    assert.deepEqual(
      registry.list().map((plugin) => plugin.name),
      ["drawing.generate", "text.echo"]
    );

    const drawing = registry.get("drawing.generate");
    assert.match(drawing.skillPromptFile, /skill\\PromptManifest\.json$/);
    assert.match(drawing.skillMarkdown, /## When To Use/);
    assert.match(drawing.skillMarkdown, /## Input Signature/);
    assert.match(drawing.skillMarkdown, /## Required Inputs/);
    assert.match(drawing.skillMarkdown, /## Success Criteria/);
    assert.match(drawing.skillMarkdown, /type Input =/);
    assert.match(drawing.skillMarkdown, /Returns exactly 1 image artifact URL\./);
    assert.equal(drawing.config.ENABLED, true);
    assert.equal(drawing.manifest.execution.runtime, "node");
    assert.equal(drawing.manifest.execution.entry, "./index.js");
    assert.equal(drawing.manifest.artifacts.enabled, true);
    assert.deepEqual(drawing.manifest.artifacts.allowedKinds, ["image"]);

    const summary = registry.list().find((plugin) => plugin.name === "drawing.generate");
    assert.equal(summary?.artifacts.enabled, true);
    assert.equal(summary?.provider?.kind, "process_plugin");
    assert.equal(summary?.provider?.transport, "child_process");
    assert.match(summary?.inputTypeSummary ?? "", /prompt: string/);
    assert.deepEqual(summary?.requiredInputs, ["prompt"]);
    assert.deepEqual(summary?.optionalInputs, ["accent", "background", "height", "width"]);
    assert.match(summary?.artifacts.summary ?? "", /1 image artifact URL/);
    assert.ok((summary?.whenToUse ?? []).length >= 1);
    assert.ok((summary?.successCriteria ?? []).length >= 2);

    const promptContext = registry.buildSystemPromptContext({
      candidateToolNames: ["drawing.generate"]
    });
    assert.equal(promptContext.timeZone, DEFAULT_TIME_ZONE);
    assert.equal(promptContext.candidateToolSkills.length, 1);
    assert.equal(promptContext.candidateToolSkills[0]?.provider?.kind, "process_plugin");
    assert.match(promptContext.candidateToolSkills[0]?.skillMarkdown ?? "", /# Skill: drawing\.generate/);
    assert.equal(promptContext.candidateToolSkills[0]?.sections?.[2]?.title, "Input Signature");
    assert.match(promptContext.candidateToolSkills[0]?.sections?.[2]?.content ?? "", /type Input =/);

    const echo = registry.get("text.echo");
    assert.match(echo.skillMarkdown, /## Avoid When/);
    assert.match(echo.skillMarkdown, /Returns no artifacts\./);
    assert.equal(echo.config.TIMEOUT_MS, 5000);
    assert.equal(echo.manifest.execution.runtime, "node");
    assert.equal(echo.manifest.artifacts.enabled, false);
  });

  await runCase("executes drawing.generate and serves an artifact through the output server", async () => {
    const registry = await loadPluginRegistry({
      projectRoot,
      outputsDir,
      outputServer: outputServerConfig
    });

    const result = await registry.execute("drawing.generate", {
      prompt: "1girl",
      width: 512,
      height: 512,
      accent: "#ff006e"
    });

    assert.equal(result.artifacts.length, 1);
    const artifact = result.artifacts[0];
    assert.ok(artifact);
    if (!artifact) {
      throw new Error("Expected one artifact.");
    }

    assert.equal(artifact.kind, "image");
    assert.equal(artifact.pluginName, "drawing.generate");
    assert.equal(artifact.timeZone, DEFAULT_TIME_ZONE);
    assert.match(artifact.createdAt, /\+08:00$/);
    assert.match(artifact.url, /^http:\/\/127\.0\.0\.1:\d+\/artifacts\/img_[a-z0-9]+\.svg$/);
    assert.equal(artifact.mime, "image/svg+xml");
    assert.ok(artifact.sizeMB >= 0);

    const contentResponse = await fetch(artifact.url);
    assert.equal(contentResponse.status, 200);
    assert.equal(contentResponse.headers.get("content-type"), "image/svg+xml");
    const svg = await contentResponse.text();
    assert.match(svg, /1girl/);
    assert.match(svg, /#ff006e/);

    assert.deepEqual(result.outputs, {
      prompt: "1girl",
      width: 512,
      height: 512,
      background: "#f8fafc",
      accent: "#ff006e"
    });
  });

  await runCase("executes text.echo without artifacts", async () => {
    const registry = await loadPluginRegistry({
      projectRoot,
      outputsDir,
      outputServer: outputServerConfig
    });

    const result = await registry.execute("text.echo", {
      text: "hello world",
      style: "upper"
    });

    assert.equal(result.summary, "Echoed text with upper style.");
    assert.deepEqual(result.artifacts, []);
    assert.deepEqual(result.outputs, {
      renderedText: "[echo] HELLO WORLD",
      style: "upper",
      length: 18
    });
  });

  await runCase("applies per-plugin process env overrides", async () => {
    process.env.TEXT_ECHO_PREFIX = "[custom] ";

    try {
      const registry = await loadPluginRegistry({
        projectRoot,
        outputsDir,
        outputServer: outputServerConfig
      });
      const result = await registry.execute("text.echo", {
        text: "hello",
        style: "identity"
      });

      assert.deepEqual(result.outputs, {
        renderedText: "[custom] hello",
        style: "identity",
        length: 14
      });
      assert.deepEqual(result.artifacts, []);
    } finally {
      delete process.env.TEXT_ECHO_PREFIX;
    }
  });

  console.log("All plugin registry checks passed.");
} finally {
  await outputServer.stop();
  await rm(absoluteOutputsDir, { recursive: true, force: true });
}
