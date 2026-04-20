export type TextTokenKind = "Word" | "Number" | "Reference" | "Symbol";

export interface TextToken {
  kind: TextTokenKind;
  value: string;
  normalized: string;
  start: number;
  end: number;
}

const LetterPattern = /\p{L}/u;
const NumberPattern = /\p{N}/u;

function isWhitespace(character: string): boolean {
  return character.trim().length === 0;
}

function isLetter(character: string): boolean {
  return LetterPattern.test(character);
}

function isNumber(character: string): boolean {
  return NumberPattern.test(character);
}

function isWordCharacter(character: string): boolean {
  return isLetter(character) || isNumber(character) || character === "_" || character === "-";
}

function scanReference(source: string, start: number): number {
  let cursor = start + 4;
  while (cursor < source.length && /[A-Za-z0-9]/.test(source[cursor]!)) {
    cursor += 1;
  }
  return cursor;
}

function scanNumber(source: string, start: number): number {
  let cursor = start;
  let seenDot = false;

  while (cursor < source.length) {
    const character = source[cursor]!;
    if (isNumber(character)) {
      cursor += 1;
      continue;
    }

    if (character === "." && !seenDot) {
      seenDot = true;
      cursor += 1;
      continue;
    }

    break;
  }

  return cursor;
}

function scanWord(source: string, start: number): number {
  let cursor = start;
  while (cursor < source.length && isWordCharacter(source[cursor]!)) {
    cursor += 1;
  }
  return cursor;
}

function scanSymbol(source: string, start: number): number {
  const remaining = source.slice(start);
  const multiCharacterSymbols = ["->", "=>"];
  const matchedSymbol = multiCharacterSymbols.find((symbol) => remaining.startsWith(symbol));
  if (matchedSymbol) {
    return start + matchedSymbol.length;
  }

  return start + 1;
}

export function tokenizeText(source: string): TextToken[] {
  const tokens: TextToken[] = [];
  let cursor = 0;

  while (cursor < source.length) {
    const character = source[cursor]!;

    if (isWhitespace(character)) {
      cursor += 1;
      continue;
    }

    if (source.startsWith("Ref#", cursor) && /[A-Za-z0-9]/.test(source[cursor + 4] ?? "")) {
      const end = scanReference(source, cursor);
      const value = source.slice(cursor, end);
      tokens.push({
        kind: "Reference",
        value,
        normalized: value.toLowerCase(),
        start: cursor,
        end
      });
      cursor = end;
      continue;
    }

    if (isNumber(character)) {
      const end = scanNumber(source, cursor);
      const value = source.slice(cursor, end);
      tokens.push({
        kind: "Number",
        value,
        normalized: value,
        start: cursor,
        end
      });
      cursor = end;
      continue;
    }

    if (isWordCharacter(character)) {
      const end = scanWord(source, cursor);
      const value = source.slice(cursor, end);
      tokens.push({
        kind: "Word",
        value,
        normalized: value.toLowerCase(),
        start: cursor,
        end
      });
      cursor = end;
      continue;
    }

    const end = scanSymbol(source, cursor);
    const value = source.slice(cursor, end);
    tokens.push({
      kind: "Symbol",
      value,
      normalized: value,
      start: cursor,
      end
    });
    cursor = end;
  }

  return tokens;
}

export function sliceFromTokenRange(source: string, firstToken: TextToken, lastToken: TextToken): string {
  return source.slice(firstToken.start, lastToken.end);
}

export function tokenSequenceEquals(tokens: TextToken[], expected: string[]): boolean {
  if (tokens.length !== expected.length) {
    return false;
  }

  return tokens.every((token, index) => token.normalized === expected[index]);
}

export function findTokenSequence(tokens: TextToken[], expected: string[], startIndex = 0): number {
  if (expected.length === 0) {
    return -1;
  }

  for (let index = startIndex; index <= tokens.length - expected.length; index += 1) {
    if (tokenSequenceEquals(tokens.slice(index, index + expected.length), expected)) {
      return index;
    }
  }

  return -1;
}

export function firstTokenOfKind(tokens: TextToken[], kind: TextTokenKind): TextToken | undefined {
  return tokens.find((token) => token.kind === kind);
}
