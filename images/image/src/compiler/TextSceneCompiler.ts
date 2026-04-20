import { compileSceneMemoryFromEventFlow, type EventFlowCompileInput, type EventFlowRecord } from "@/compiler/eventFlow/EventFlowCompiler";
import { TextActionRules, type TextActionObjectKind, type TextActionRule } from "@/compiler/TextSceneLexicon";
import { sliceFromTokenRange, tokenizeText, type TextToken } from "@/parsing/TextTokens";

export interface TextSceneCompileInput {
  sceneId?: string | undefined;
  text?: string | undefined;
  lines?: string[] | undefined;
  viewport?: EventFlowCompileInput["viewport"];
}

interface TimestampParseResult {
  time?: string;
  body: string;
}

interface VerbMatch {
  rule: TextActionRule;
  startIndex: number;
  length: number;
}

function isDigit(character: string): boolean {
  const code = character.charCodeAt(0);
  return code >= 48 && code <= 57;
}

function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function splitInputLines(input: TextSceneCompileInput): string[] {
  if (input.lines && input.lines.length > 0) {
    return input.lines.map((line) => line.trim()).filter(Boolean);
  }

  if (!input.text) {
    return [];
  }

  return input.text
    .split(/\r?\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function isTimestampCharacter(character: string): boolean {
  return isDigit(character) || character === "-" || character === ":" || character === "." || character === "T" || character === "Z";
}

function extractTimestamp(line: string): TimestampParseResult {
  let cursor = 0;
  let sawColon = false;

  while (cursor < line.length) {
    const character = line[cursor]!;
    if (isTimestampCharacter(character)) {
      if (character === ":") {
        sawColon = true;
      }
      cursor += 1;
      continue;
    }

    if (character === " " && !sawColon) {
      cursor += 1;
      continue;
    }

    break;
  }

  if (!sawColon || cursor === 0) {
    return { body: line };
  }

  const rawTime = line.slice(0, cursor).trim();
  let bodyStart = cursor;
  while (bodyStart < line.length && [" ", "|", "-", "–", "—"].includes(line[bodyStart]!)) {
    bodyStart += 1;
  }

  return {
    ...(rawTime ? { time: rawTime.replace(" ", "T") } : {}),
    body: line.slice(bodyStart).trim()
  };
}

function splitSegmentEntry(segment: string): { key: string; value: string } | undefined {
  const separators = [":", "="];
  const separatorIndex = separators
    .map((separator) => segment.indexOf(separator))
    .filter((index) => index >= 0)
    .sort((first, second) => first - second)[0];

  if (separatorIndex === undefined) {
    return undefined;
  }

  const key = segment.slice(0, separatorIndex).trim().toLowerCase();
  const value = segment.slice(separatorIndex + 1).trim();
  return key && value ? { key, value } : undefined;
}

function parseStructuredSegments(body: string, time: string | undefined): EventFlowRecord | undefined {
  const segments = body.split("|").map((segment) => segment.trim()).filter(Boolean);
  if (segments.length < 2) {
    return undefined;
  }

  const mapped = new Map<string, string>();
  for (const segment of segments) {
    const entry = splitSegmentEntry(segment);
    if (!entry) {
      return undefined;
    }

    mapped.set(entry.key, entry.value);
  }

  const action = mapped.get("action") ?? mapped.get("verb") ?? mapped.get("type");
  if (!action) {
    return undefined;
  }

  return {
    ...(time ? { time } : {}),
    ...(mapped.get("subject") ? { subject: mapped.get("subject") } : {}),
    action,
    ...(mapped.get("object") ? { object: mapped.get("object") } : {}),
    ...(mapped.get("target") ? { target: mapped.get("target") } : {}),
    ...(mapped.get("summary") ? { summary: mapped.get("summary") } : {}),
    ...(mapped.get("state") ? { stateKey: mapped.get("state") } : {}),
    ...(mapped.get("value") ? { stateValue: mapped.get("value") } : {}),
    ...(mapped.get("subjectrole") ? { subjectRole: mapped.get("subjectrole") } : {}),
    ...(mapped.get("objectrole") ? { objectRole: mapped.get("objectrole") } : {})
  };
}

function tokensToText(source: string, tokens: TextToken[]): string {
  if (tokens.length === 0) {
    return "";
  }

  return normalizeWhitespace(sliceFromTokenRange(source, tokens[0]!, tokens.at(-1)!));
}

function parseArrowFlow(body: string, time: string | undefined): EventFlowRecord | undefined {
  const tokens = tokenizeText(body);
  const arrowIndex = tokens.findIndex((token) => token.kind === "Symbol" && ["->", "=>", "→"].includes(token.value));
  if (arrowIndex <= 0 || arrowIndex >= tokens.length - 1) {
    return undefined;
  }

  const subjectTokens = tokens.slice(0, arrowIndex).filter((token) => token.kind !== "Symbol");
  const objectTokens = tokens.slice(arrowIndex + 1).filter((token) => token.kind !== "Symbol");
  const subject = tokensToText(body, subjectTokens);
  const object = tokensToText(body, objectTokens);
  if (!subject || !object) {
    return undefined;
  }

  return {
    ...(time ? { time } : {}),
    subject,
    action: "connects",
    object
  };
}

function matchAlias(tokens: TextToken[], startIndex: number, alias: string[]): boolean {
  if (startIndex + alias.length > tokens.length) {
    return false;
  }

  return alias.every((part, offset) => tokens[startIndex + offset]?.normalized === part);
}

function findVerbMatch(tokens: TextToken[]): VerbMatch | undefined {
  const semanticTokens = tokens.filter((token) => token.kind !== "Symbol");
  const sortedAliases = TextActionRules.flatMap((rule) => rule.aliases.map((alias) => ({ rule, alias }))).sort(
    (first, second) => second.alias.length - first.alias.length
  );

  for (let startIndex = 1; startIndex < semanticTokens.length - 1; startIndex += 1) {
    for (const candidate of sortedAliases) {
      if (matchAlias(semanticTokens, startIndex, candidate.alias)) {
        return {
          rule: candidate.rule,
          startIndex,
          length: candidate.alias.length
        };
      }
    }
  }

  return undefined;
}

function parseAssignmentSentence(body: string, time: string | undefined): EventFlowRecord | undefined {
  const tokens = tokenizeText(body);
  const equalIndex = tokens.findIndex((token) => token.kind === "Symbol" && token.value === "=");
  if (equalIndex <= 1 || equalIndex >= tokens.length - 1) {
    return undefined;
  }

  const stateKeyToken = tokens[equalIndex - 1]!;
  const subjectTokens = tokens.slice(0, equalIndex - 1).filter((token) => token.kind !== "Symbol");
  const valueTokens = tokens.slice(equalIndex + 1).filter((token) => token.kind !== "Symbol");
  const subject = tokensToText(body, subjectTokens);
  const stateValue = tokensToText(body, valueTokens);

  if (!subject || !stateKeyToken.value || !stateValue) {
    return undefined;
  }

  return {
    ...(time ? { time } : {}),
    subject,
    action: "sets",
    target: subject,
    stateKey: normalizeWhitespace(stateKeyToken.value),
    stateValue
  };
}

function parseVerbSentence(body: string, time: string | undefined): EventFlowRecord | undefined {
  const tokens = tokenizeText(body).filter((token) => token.kind !== "Symbol");
  const match = findVerbMatch(tokens);
  if (!match) {
    return undefined;
  }

  const subjectTokens = tokens.slice(0, match.startIndex);
  const objectTokens = tokens.slice(match.startIndex + match.length);
  const subject = tokensToText(body, subjectTokens);
  const object = tokensToText(body, objectTokens);

  if (!subject || !object) {
    return undefined;
  }

  if (match.rule.objectKind === "state") {
    return {
      ...(time ? { time } : {}),
      subject,
      action: match.rule.action,
      target: subject,
      object,
      stateValue: object
    };
  }

  return {
    ...(time ? { time } : {}),
    subject,
    action: match.rule.action,
    object
  };
}

function isEntityToken(token: TextToken): boolean {
  if (token.kind === "Reference") {
    return true;
  }

  if (token.kind !== "Word" || token.value.length === 0) {
    return false;
  }

  const firstCharacter = token.value[0]!;
  return firstCharacter >= "A" && firstCharacter <= "Z";
}

function extractEntityCandidates(body: string): string[] {
  const candidates = tokenizeText(body)
    .filter(isEntityToken)
    .map((token) => normalizeWhitespace(token.value));

  return [...new Set(candidates)];
}

function parseSentence(body: string, time: string | undefined): EventFlowRecord | undefined {
  return parseAssignmentSentence(body, time) ?? parseVerbSentence(body, time);
}

function parseFallback(body: string, time: string | undefined): EventFlowRecord | undefined {
  const candidates = extractEntityCandidates(body);
  if (candidates.length === 0) {
    return undefined;
  }

  return {
    ...(time ? { time } : {}),
    subject: candidates[0],
    action: "observes",
    ...(candidates[1] ? { object: candidates[1] } : {}),
    summary: body
  };
}

export function parseEventFlowTextToRecords(input: TextSceneCompileInput): EventFlowRecord[] {
  return splitInputLines(input)
    .map((line) => {
      const { time, body } = extractTimestamp(line);
      return parseStructuredSegments(body, time) ?? parseArrowFlow(body, time) ?? parseSentence(body, time) ?? parseFallback(body, time);
    })
    .filter((record): record is EventFlowRecord => Boolean(record));
}

export function compileSceneMemoryFromText(input: TextSceneCompileInput) {
  return compileSceneMemoryFromEventFlow({
    sceneId: input.sceneId,
    viewport: input.viewport,
    records: parseEventFlowTextToRecords(input)
  });
}
