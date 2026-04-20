const SearchSeparatorPattern = /[^\p{L}\p{N}]+/gu;

export function normalizeSceneSearchText(value: string): string {
  return value.toLowerCase().replace(SearchSeparatorPattern, " ").trim();
}

export function tokenizeSceneSearchText(value: string): string[] {
  return normalizeSceneSearchText(value).split(/\s+/).filter(Boolean);
}
