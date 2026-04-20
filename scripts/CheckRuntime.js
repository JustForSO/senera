import {
  buildRuntimeSystemPromptStack,
  loadPluginRegistry
} from "../src/index.js";

const projectRoot = process.cwd();
const pluginRegistry = await loadPluginRegistry({
  projectRoot
});
const systemPromptStack = buildRuntimeSystemPromptStack(
  pluginRegistry.buildSystemPromptContext(),
  {
    projectRoot
  }
);

console.log(`Runtime, plugin manifests, artifact policies, and prompt templates load directly from modular source JS. Time zone: ${pluginRegistry.runtimeContext.timeZone}. Server: ${pluginRegistry.runtimeContext.outputServer.origin}${pluginRegistry.runtimeContext.outputServer.routePath}. Prompt layers: ${systemPromptStack.layers.length}. System prompt chars: ${systemPromptStack.prompt.length}.`);
