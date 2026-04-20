import { spawn } from "node:child_process";

import { resolveWorkspacePath } from "../../shared/WorkspacePaths.js";
import { JsonRpcMessageBuffer, encodeJsonRpcMessage } from "./JsonRpcMessageBuffer.js";

export class StdioMcpTransport {
  constructor(options = {}) {
    this.definition = options.definition;
    this.context = options.context ?? {};
    this.spawnImpl = options.spawnImpl ?? spawn;
    this.process = null;
    this.started = false;
    this.requestCounter = 0;
    this.pending = new Map();
    this.stderrChunks = [];
    this.messageBuffer = new JsonRpcMessageBuffer();
    this.startPromise = null;
  }

  async start() {
    if (this.started) {
      return;
    }
    if (this.startPromise) {
      return this.startPromise;
    }

    this.startPromise = new Promise((resolvePromise, rejectPromise) => {
      let startSettled = false;
      const transport = this.definition.transport;
      this.stderrChunks = [];
      this.messageBuffer = new JsonRpcMessageBuffer();
      const cwd = transport.cwd
        ? resolveWorkspacePath(this.context.projectRoot ?? process.cwd(), transport.cwd)
        : (this.context.projectRoot ?? process.cwd());
      const child = this.spawnImpl(transport.command, transport.args, {
        cwd,
        env: {
          ...process.env,
          ...(transport.env ?? {})
        },
        shell: transport.shell ?? false,
        stdio: ["pipe", "pipe", "pipe"]
      });

      this.process = child;
      child.stdout.on("data", (chunk) => this.handleStdoutChunk(chunk));
      child.stderr.on("data", (chunk) => this.stderrChunks.push(chunk));
      child.once("error", (error) => {
        this.started = false;
        this.process = null;
        this.startPromise = null;
        if (!startSettled) {
          startSettled = true;
          rejectPromise(error);
        }
        this.rejectAllPending(error);
      });
      child.once("spawn", () => {
        this.started = true;
        if (!startSettled) {
          startSettled = true;
          resolvePromise();
        }
      });
      child.once("close", (code) => {
        const error = new Error(
          `MCP server "${this.definition.serverId}" exited with code ${code ?? 0}.${formatStderr(this.stderrChunks)}`
        );
        this.started = false;
        this.process = null;
        this.startPromise = null;
        if (!startSettled) {
          startSettled = true;
          rejectPromise(error);
        }
        this.rejectAllPending(error);
      });
    });

    return this.startPromise;
  }

  async request(method, params = {}, timeoutMs = null) {
    await this.start();
    const id = `${this.definition.serverId}_${++this.requestCounter}`;
    const request = {
      jsonrpc: "2.0",
      id,
      method,
      params
    };
    const timeout = Number.isInteger(timeoutMs) && timeoutMs > 0
      ? timeoutMs
      : this.definition.lifecycle.requestTimeoutMs;

    return new Promise((resolvePromise, rejectPromise) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        rejectPromise(new Error(`MCP request "${method}" timed out after ${timeout}ms.`));
      }, timeout);
      this.pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          resolvePromise(value);
        },
        reject: (error) => {
          clearTimeout(timer);
          rejectPromise(error);
        }
      });

      this.process?.stdin.write(encodeJsonRpcMessage(request));
    });
  }

  async notify(method, params = {}) {
    await this.start();
    this.process?.stdin.write(encodeJsonRpcMessage({
      jsonrpc: "2.0",
      method,
      params
    }));
  }

  async close() {
    this.started = false;
    this.startPromise = null;
    if (!this.process) {
      return;
    }

    const child = this.process;
    this.process = null;
    child.kill();
  }

  handleStdoutChunk(chunk) {
    const messages = this.messageBuffer.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    for (const message of messages) {
      if (Object.prototype.hasOwnProperty.call(message, "id")) {
        const pending = this.pending.get(String(message.id));
        if (!pending) {
          continue;
        }
        this.pending.delete(String(message.id));
        if (message.error) {
          pending.reject(new Error(formatJsonRpcError(message.error)));
        } else {
          pending.resolve(message.result);
        }
      }
    }
  }

  rejectAllPending(error) {
    for (const pending of this.pending.values()) {
      pending.reject(error);
    }
    this.pending.clear();
  }
}

function formatJsonRpcError(error) {
  if (!error || typeof error !== "object") {
    return String(error);
  }

  const code = typeof error.code === "number" ? ` code ${error.code}.` : "";
  const message = typeof error.message === "string" ? error.message : "Unknown JSON-RPC error.";
  return `${message}${code}`;
}

function formatStderr(chunks) {
  const stderr = Buffer.concat(chunks).toString("utf8").trim();
  return stderr.length > 0 ? ` stderr: ${stderr}` : "";
}
