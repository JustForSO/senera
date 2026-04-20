import type { Direction } from "@/spatial/GeometryMath";
import type { SceneQueryPlan } from "@/query/SceneQueryAst";
import { firstTokenOfKind, tokenizeText, type TextToken } from "@/parsing/TextTokens";
import { QueryCanonicalTokenMap, QueryDirectionByToken } from "@/query/SceneQueryLexicon";
import {
  DefaultResolvedSceneRuntimeProfile,
  buildSceneQueryCompileOptions,
  type SceneQueryCompileOptions
} from "@/runtime/SceneRuntimeProfile";

interface OffsetParseResult {
  anchor: { kind: "Reference"; reference: string };
  direction: Direction;
  distance: number;
}

export const DefaultSceneQueryCompileOptions = buildSceneQueryCompileOptions(DefaultResolvedSceneRuntimeProfile);

function normalizeSemanticToken(token: TextToken): string {
  return QueryCanonicalTokenMap.get(token.normalized) ?? token.normalized;
}

function parseNumberToken(token: TextToken | undefined): number | undefined {
  if (!token || token.kind !== "Number") {
    return undefined;
  }

  const numericValue = Number.parseFloat(token.value);
  return Number.isFinite(numericValue) ? numericValue : undefined;
}

function findDirection(tokens: TextToken[]): { index: number; direction: Direction } | undefined {
  for (let index = 0; index < tokens.length; index += 1) {
    const direction = QueryDirectionByToken.get(normalizeSemanticToken(tokens[index]!));
    if (direction) {
      return {
        index,
        direction
      };
    }
  }

  return undefined;
}

function findReferenceIndex(tokens: TextToken[]): number {
  return tokens.findIndex((token) => token.kind === "Reference");
}

function findNearestNumber(tokens: TextToken[], index: number, step: -1 | 1): number | undefined {
  for (let cursor = index + step; cursor >= 0 && cursor < tokens.length; cursor += step) {
    const parsed = parseNumberToken(tokens[cursor]);
    if (parsed !== undefined) {
      return parsed;
    }
  }

  return undefined;
}

function parseOffsetQuery(tokens: TextToken[], options: SceneQueryCompileOptions): OffsetParseResult | undefined {
  const referenceIndex = findReferenceIndex(tokens);
  if (referenceIndex < 0) {
    return undefined;
  }

  const direction = findDirection(tokens);
  if (!direction) {
    return undefined;
  }

  const explicitDistance =
    referenceIndex < direction.index
      ? findNearestNumber(tokens, direction.index, 1)
      : findNearestNumber(tokens, direction.index, -1) ?? findNearestNumber(tokens, direction.index, 1);

  return {
    anchor: {
      kind: "Reference",
      reference: tokens[referenceIndex]!.value
    },
    direction: direction.direction,
    distance: explicitDistance ?? options.defaultOffsetDistance
  };
}

function hasSemanticToken(tokens: TextToken[], expected: string): boolean {
  return tokens.some((token) => normalizeSemanticToken(token) === expected);
}

function parseEventQuery(tokens: TextToken[], options: SceneQueryCompileOptions) {
  const reference = firstTokenOfKind(tokens, "Reference");
  const hasEventIntent = hasSemanticToken(tokens, "events") || hasSemanticToken(tokens, "history");
  const hasGlobalIntent = hasSemanticToken(tokens, "all-events") || hasSemanticToken(tokens, "event-timeline");

  if (reference && hasEventIntent) {
    return {
      selector: { kind: "Reference" as const, reference: reference.value },
      limit: options.defaultObjectEventLimit
    };
  }

  if (!reference && hasGlobalIntent) {
    return {
      limit: options.defaultSceneEventLimit
    };
  }

  return undefined;
}

export function compileSceneQuery(input: string, options: SceneQueryCompileOptions = DefaultSceneQueryCompileOptions): SceneQueryPlan {
  const trimmed = input.trim();
  const diagnostics: string[] = [];
  const tokens = tokenizeText(trimmed);

  const offsetQuery = parseOffsetQuery(tokens, options);
  if (offsetQuery) {
    return {
      sourceText: input,
      expression: {
        kind: "FindAtOffset",
        anchor: offsetQuery.anchor,
        direction: offsetQuery.direction,
        distance: offsetQuery.distance
      },
      diagnostics
    };
  }

  const eventQuery = parseEventQuery(tokens, options);
  if (eventQuery) {
    return {
      sourceText: input,
      expression: {
        kind: "ListEvents",
        ...(eventQuery.selector ? { selector: eventQuery.selector } : {}),
        limit: eventQuery.limit
      },
      diagnostics
    };
  }

  const directReference = firstTokenOfKind(tokens, "Reference");
  if (directReference) {
    return {
      sourceText: input,
      expression: {
        kind: "DescribeObject",
        selector: {
          kind: "Reference",
          reference: directReference.value
        }
      },
      diagnostics
    };
  }

  if (trimmed.length === 0) {
    diagnostics.push("Empty query text falls back to label search.");
  }

  return {
    sourceText: input,
    expression: {
      kind: "SearchObjects",
      text: trimmed,
      limit: options.defaultSearchLimit
    },
    diagnostics
  };
}
