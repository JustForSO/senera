export function normalizeMemoryText(value) {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function tokenizeMemoryText(value) {
  const normalized = normalizeMemoryText(value);
  const matches = normalized.match(/[\p{L}\p{N}]+/gu);
  return matches ? [...new Set(matches)] : [];
}

export function uniqueStrings(values) {
  return [...new Set(
    (Array.isArray(values) ? values : [])
      .filter((value) => typeof value === "string")
      .map((value) => value.trim())
      .filter(Boolean)
  )];
}

export function buildMemoryEntrySearchCorpus(entry) {
  return uniqueStrings([
    entry.title,
    entry.summary,
    entry.content,
    ...(entry.tags ?? []),
    ...(entry.entities ?? []),
    ...(entry.aliases ?? [])
  ]);
}

export function slugifyMemoryToken(value) {
  const normalized = String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");

  return normalized.length > 0 ? normalized : "entry";
}
