export function resolveSearchToolName(xmlRuntimeConfig = {}) {
  const progressiveDisclosure = xmlRuntimeConfig?.progressiveDisclosure ?? {};
  const searchTool = progressiveDisclosure.searchTool ?? {};
  if (searchTool.enabled === false) {
    return null;
  }

  return typeof searchTool.name === "string" && searchTool.name.trim().length > 0
    ? searchTool.name.trim()
    : null;
}

