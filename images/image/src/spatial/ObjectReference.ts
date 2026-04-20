function isAsciiAlphaNumeric(character: string): boolean {
  const code = character.charCodeAt(0);
  return (code >= 48 && code <= 57) || (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}

function collectAlphaNumericTokens(value: string): string[] {
  const tokens: string[] = [];
  let currentToken = "";

  for (const character of value) {
    if (isAsciiAlphaNumeric(character)) {
      currentToken += character;
      continue;
    }

    if (currentToken.length > 0) {
      tokens.push(currentToken);
      currentToken = "";
    }
  }

  if (currentToken.length > 0) {
    tokens.push(currentToken);
  }

  return tokens;
}

function splitTokenBoundaries(token: string): string[] {
  return token
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .split(/\s+/)
    .filter(Boolean);
}

function capitalizeToken(token: string): string {
  if (/^\d+$/.test(token)) {
    return token;
  }

  return token.slice(0, 1).toUpperCase() + token.slice(1).toLowerCase();
}

export function toPascalToken(value: string): string {
  const tokens = collectAlphaNumericTokens(value).flatMap(splitTokenBoundaries);
  if (tokens.length === 0) {
    return "Object";
  }

  return tokens.map(capitalizeToken).join("");
}

export function buildReferenceId(input: string, fallbackIndex = 1): string {
  const normalized = input.startsWith("Ref#") ? toPascalToken(input.slice(4)) : toPascalToken(input);
  const suffix = fallbackIndex > 1 ? String(fallbackIndex) : "";
  return `Ref#${normalized}${suffix}`;
}

export function ensureUniqueReferenceId(desiredId: string, usedIds: Set<string>): string {
  if (!usedIds.has(desiredId)) {
    usedIds.add(desiredId);
    return desiredId;
  }

  let counter = 2;
  while (usedIds.has(`${desiredId}${counter}`)) {
    counter += 1;
  }

  const uniqueId = `${desiredId}${counter}`;
  usedIds.add(uniqueId);
  return uniqueId;
}
