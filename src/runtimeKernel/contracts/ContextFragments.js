const DEFAULT_FRAGMENT_PRIORITY = 100;
const DEFAULT_FRAGMENT_CHANNELS = Object.freeze(["system", "follow_up"]);

export function createContextFragment(input = {}) {
  return {
    fragmentId: normalizeString(input.fragmentId, "fragment"),
    title: normalizeOptionalString(input.title),
    summary: normalizeOptionalString(input.summary),
    xml: normalizeOptionalString(input.xml),
    priority: Number.isFinite(input.priority) ? input.priority : DEFAULT_FRAGMENT_PRIORITY,
    channels: normalizeChannels(input.channels),
    metadata: isRecord(input.metadata) ? structuredClone(input.metadata) : {}
  };
}

export function filterContextFragmentsByChannel(fragments, channel) {
  return (Array.isArray(fragments) ? fragments : [])
    .map((fragment) => createContextFragment(fragment))
    .filter((fragment) => fragment.channels.includes(channel));
}

export function sortContextFragments(fragments) {
  return [...(Array.isArray(fragments) ? fragments : [])]
    .map((fragment) => createContextFragment(fragment))
    .sort((left, right) => left.priority - right.priority || left.fragmentId.localeCompare(right.fragmentId));
}

function normalizeChannels(value) {
  const channels = Array.isArray(value)
    ? value.filter((item) => typeof item === "string" && item.trim().length > 0).map((item) => item.trim())
    : [];

  return channels.length > 0 ? [...new Set(channels)] : [...DEFAULT_FRAGMENT_CHANNELS];
}

function normalizeString(value, fallback) {
  if (typeof value === "string" && value.trim().length > 0) {
    return value.trim();
  }
  return fallback;
}

function normalizeOptionalString(value) {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
