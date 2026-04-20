import { ExecutionStrategyContextFragmentProvider } from "./ExecutionStrategyContextFragmentProvider.js";
import { McpContextFragmentProvider } from "./McpContextFragmentProvider.js";
import { sortContextFragments } from "../contracts/ContextFragments.js";
import { MemoryBankContextFragmentProvider } from "./MemoryBankContextFragmentProvider.js";
import { MemoryRoutingContextFragmentProvider } from "./MemoryRoutingContextFragmentProvider.js";
import { SceneContextFragmentProvider } from "./SceneContextFragmentProvider.js";
import { ToolExposureContextFragmentProvider } from "./ToolExposureContextFragmentProvider.js";

export class RuntimeContextProviderRegistry {
  constructor(options = {}) {
    this.providers = normalizeProviders(options.providers);
  }

  list() {
    return [...this.providers];
  }

  get(fragmentId) {
    return this.providers.find((provider) => provider.fragmentId === fragmentId) ?? null;
  }

  async buildFragment(fragmentId, input = {}) {
    const provider = this.get(fragmentId);
    if (!provider) {
      return null;
    }

    return provider.buildFragment(input);
  }

  async buildFragments(input = {}) {
    const fragments = [];
    for (const provider of this.providers) {
      const fragment = await provider.buildFragment(input);
      if (fragment) {
        fragments.push(fragment);
      }
    }
    return sortContextFragments(fragments);
  }
}

export function createDefaultRuntimeContextProviders() {
  return [
    new SceneContextFragmentProvider(),
    new MemoryBankContextFragmentProvider(),
    new MemoryRoutingContextFragmentProvider(),
    new ToolExposureContextFragmentProvider(),
    new McpContextFragmentProvider(),
    new ExecutionStrategyContextFragmentProvider()
  ];
}

function normalizeProviders(value) {
  const providers = Array.isArray(value) && value.length > 0
    ? value
    : createDefaultRuntimeContextProviders();

  return providers.filter((provider) => provider && typeof provider.buildFragment === "function");
}
