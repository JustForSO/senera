import { XmlSkillRuntime } from "../src/index.js";

const prompt = await readPrompt(process.argv.slice(2));
if (!prompt) {
  throw new Error("Provide a prompt as CLI args or through stdin.");
}

const runtime = await XmlSkillRuntime.create({
  projectRoot: process.cwd()
});

const result = await runtime.run(prompt, {
  onEvent: handleEvent
});

process.stdout.write(`\n[done] mode=${result.mode}\n`);
if (result.mode === "ask_user" && result.askUser?.question) {
  process.stdout.write(`[ask_user] ${result.askUser.question}\n`);
}
if (result.mode === "plugin" && result.pluginResult?.artifacts?.length > 0) {
  process.stdout.write(`[artifacts] ${result.pluginResult.artifacts.map((artifact) => artifact.url).join(", ")}\n`);
}

async function readPrompt(args) {
  const cliPrompt = args.join(" ").trim();
  if (cliPrompt.length > 0) {
    return cliPrompt;
  }

  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
  }

  return Buffer.concat(chunks).toString("utf8").trim();
}

function handleEvent(event) {
  if (event.source === "model" && event.type === "stream.started") {
    process.stdout.write(`\n[${event.phase}]\n`);
    return;
  }

  if (event.source === "model" && event.type === "stream.delta") {
    process.stdout.write(event.delta);
    return;
  }

  if (event.source === "model" && event.type === "stream.completed") {
    process.stdout.write("\n");
    return;
  }

  if (event.type === "plugin.started") {
    process.stdout.write(
      `\n[plugin] ${event.invocation.tool} ${JSON.stringify(event.invocation.input)}\n`
    );
    return;
  }

  if (event.type === "plugin.completed") {
    process.stdout.write(`[plugin:done] ${event.pluginResult.summary}\n`);
  }
}
