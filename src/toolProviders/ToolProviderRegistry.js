export class ToolProviderRegistry {
  constructor(options = {}) {
    this.providers = Array.isArray(options.providers) ? options.providers.filter(Boolean) : [];
    this.snapshots = new Map();
  }

  async refresh(options = {}) {
    for (const provider of this.providers) {
      if (typeof provider?.refresh === "function") {
        await provider.refresh(options);
      }
    }

    this.snapshots.set(
      getSnapshotKey(options),
      buildBindingSnapshot(this.providers, options)
    );
  }

  listBindings(options = {}) {
    return [...this.getSnapshot(options).bindingIndex.values()]
      .sort((left, right) => left.name.localeCompare(right.name));
  }

  list(options = {}) {
    return this.listBindings(options).map((binding) => binding.summary);
  }

  get(name, options = {}) {
    const binding = this.getSnapshot(options).bindingIndex.get(name);
    if (!binding) {
      throw new Error(`Unknown tool "${name}".`);
    }
    return binding;
  }

  listSkillPrompts(names, options = {}) {
    if (!Array.isArray(names) || names.length === 0) {
      return [];
    }

    return names.map((name) => this.get(name, options).skillPrompt);
  }

  async execute(name, input, options = {}) {
    const binding = this.get(name, options);
    if (typeof binding.execute !== "function") {
      throw new Error(`Tool "${name}" does not declare an executable provider binding.`);
    }

    return binding.execute(input, options);
  }

  getSnapshot(options = {}) {
    const snapshotKey = getSnapshotKey(options);
    if (!this.snapshots.has(snapshotKey)) {
      this.snapshots.set(snapshotKey, buildBindingSnapshot(this.providers, options));
    }

    return this.snapshots.get(snapshotKey);
  }
}

function buildBindingSnapshot(providers, options) {
  return {
    bindingIndex: buildBindingIndex(providers, options)
  };
}

function buildBindingIndex(providers, options) {
  const bindingIndex = new Map();
  const bindingOwners = new Map();

  for (const provider of providers) {
    const providerId = normalizeProviderId(provider);
    const bindings = resolveProviderBindings(provider, providerId, options);

    for (const binding of bindings) {
      if (!binding || typeof binding.name !== "string" || binding.name.trim().length === 0) {
        throw new Error(`Tool provider "${providerId}" returned an invalid binding.`);
      }

      const existingProviderId = bindingOwners.get(binding.name);
      if (existingProviderId) {
        throw new Error(
          `Duplicate tool "${binding.name}" registered by providers "${existingProviderId}" and "${providerId}".`
        );
      }

      bindingIndex.set(binding.name, binding);
      bindingOwners.set(binding.name, providerId);
    }
  }

  return bindingIndex;
}

function resolveProviderBindings(provider, providerId, options) {
  if (typeof provider?.listBindings !== "function") {
    throw new Error(`Tool provider "${providerId}" must expose a listBindings() method.`);
  }

  const bindings = provider.listBindings(options);
  if (!Array.isArray(bindings)) {
    throw new Error(`Tool provider "${providerId}" must return an array of bindings.`);
  }

  return bindings;
}

function normalizeProviderId(provider) {
  if (typeof provider?.providerId === "string" && provider.providerId.trim().length > 0) {
    return provider.providerId.trim();
  }

  return provider?.constructor?.name ?? "anonymous_provider";
}

function getSnapshotKey(options) {
  return typeof options?.sessionId === "string" && options.sessionId.trim().length > 0
    ? options.sessionId.trim()
    : "default";
}
