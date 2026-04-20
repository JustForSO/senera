import { spawn } from "node:child_process";
import { resolve } from "node:path";

import parseJson from "json-parse-even-better-errors";

import {
  DEFAULT_PLUGIN_TIMEOUT_MS,
  PROCESS_ENTRY_PLACEHOLDER,
  PROCESS_STDIO_CONFIGURATION,
  RUNTIME_COMMAND_DEFAULTS,
  RUNTIME_ENVIRONMENT_VARIABLES
} from "./PluginRegistryConstants.js";
import { getPluginTimeoutMs } from "./PluginEnvironment.js";
import { pluginProcessResultSchema } from "./PluginSchemas.js";

const runtimeResolvers = Object.freeze({
  node: ({ resolvedEntry, args }) => ({
    command: process.execPath,
    args: resolvedEntry ? [resolvedEntry, ...args] : [...args]
  }),
  python: ({ resolvedEntry, args }) => ({
    command: process.env[RUNTIME_ENVIRONMENT_VARIABLES.pythonBinary] ?? RUNTIME_COMMAND_DEFAULTS.python,
    args: resolvedEntry ? [resolvedEntry, ...args] : [...args]
  }),
  powershell: ({ resolvedEntry, args }) => ({
    command: process.env[RUNTIME_ENVIRONMENT_VARIABLES.powershellBinary] ?? RUNTIME_COMMAND_DEFAULTS.powershell,
    args: resolvedEntry ? ["-File", resolvedEntry, ...args] : [...args]
  }),
  command: ({ execution, resolvedEntry, args }) => ({
    command: execution.command,
    args: args.map((arg) => (arg === PROCESS_ENTRY_PLACEHOLDER && resolvedEntry ? resolvedEntry : arg))
  })
});

export async function executeProcessPlugin(runtimeContext, plugin, input, callId) {
  const resolvedExecution = resolveExecution(plugin);
  const timeoutMs = getPluginTimeoutMs(plugin.config) ?? DEFAULT_PLUGIN_TIMEOUT_MS;
  const child = spawn(resolvedExecution.command, resolvedExecution.args, {
    cwd: resolvedExecution.cwd,
    shell: plugin.manifest.execution.shell,
    stdio: PROCESS_STDIO_CONFIGURATION,
    env: {
      ...process.env,
      ...plugin.rawEnv
    }
  });

  child.stdin.write(
    JSON.stringify({
      input,
      config: plugin.config,
      context: {
        callId,
        pluginName: plugin.name,
        pluginDir: plugin.sourceDir,
        projectRoot: runtimeContext.projectRoot,
        outputsDir: runtimeContext.outputsDir,
        artifactPolicy: plugin.manifest.artifacts,
        artifactProxy: {
          origin: runtimeContext.outputServer.origin,
          routePath: runtimeContext.outputServer.routePath
        }
      }
    })
  );
  child.stdin.end();

  const { exitCode, stdout, stderr } = await collectChildProcessResult(child, timeoutMs);
  if (exitCode !== 0) {
    throw new Error(
      `Plugin "${plugin.name}" exited with code ${exitCode}.${stderr ? ` stderr: ${stderr}` : ""}`
    );
  }

  return pluginProcessResultSchema.parse(parseJson(stdout));
}

function resolveExecution(plugin) {
  const execution = plugin.manifest.execution;
  const cwd = execution.cwd ? resolve(plugin.sourceDir, execution.cwd) : plugin.sourceDir;
  const args = execution.args.map((arg) => substituteExecutionArgument(plugin, arg));
  const resolvedEntry = execution.entry
    ? resolve(plugin.sourceDir, execution.entry.replace(/^\.\//, ""))
    : null;
  const resolveRuntime = runtimeResolvers[execution.runtime];

  if (!resolveRuntime) {
    throw new Error(`Unsupported runtime for plugin "${plugin.name}".`);
  }

  return {
    ...resolveRuntime({ execution, resolvedEntry, args }),
    cwd
  };
}

function substituteExecutionArgument(plugin, arg) {
  if (arg === PROCESS_ENTRY_PLACEHOLDER) {
    return arg;
  }

  if (arg.startsWith("./")) {
    return resolve(plugin.sourceDir, arg.slice(2));
  }

  return arg;
}

function collectChildProcessResult(child, timeoutMs) {
  return new Promise((resolvePromise, rejectPromise) => {
    const stdoutChunks = [];
    const stderrChunks = [];
    const timeout = setTimeout(() => {
      child.kill();
      rejectPromise(new Error(`Plugin process timed out after ${timeoutMs}ms.`));
    }, timeoutMs);

    child.stdout.on("data", (chunk) => stdoutChunks.push(chunk));
    child.stderr.on("data", (chunk) => stderrChunks.push(chunk));

    child.once("error", (error) => {
      clearTimeout(timeout);
      rejectPromise(error);
    });

    child.once("close", (code) => {
      clearTimeout(timeout);
      resolvePromise({
        exitCode: code ?? 0,
        stdout: Buffer.concat(stdoutChunks).toString("utf8").trim(),
        stderr: Buffer.concat(stderrChunks).toString("utf8").trim()
      });
    });
  });
}
