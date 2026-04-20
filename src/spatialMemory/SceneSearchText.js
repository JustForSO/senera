const SearchSeparatorPattern = /[^\p{L}\p{N}]+/gu;

export function normalizeSceneSearchText(value) {
  return value.toLowerCase().replace(SearchSeparatorPattern, " ").trim();
}

export function tokenizeSceneSearchText(value) {
  return normalizeSceneSearchText(value).split(/\s+/).filter(Boolean);
}
