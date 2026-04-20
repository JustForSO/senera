import type { Direction } from "@/spatial/GeometryMath";

export interface ReferenceSelector {
  kind: "Reference";
  reference: string;
}

export interface TextSelector {
  kind: "Text";
  text: string;
  limit?: number;
}

export type QuerySelector = ReferenceSelector | TextSelector;

export interface DescribeObjectQuery {
  kind: "DescribeObject";
  selector: ReferenceSelector;
}

export interface OffsetLookupQuery {
  kind: "FindAtOffset";
  anchor: ReferenceSelector;
  direction: Direction;
  distance: number;
}

export interface SearchObjectsQuery {
  kind: "SearchObjects";
  text: string;
  limit: number;
}

export interface ListEventsQuery {
  kind: "ListEvents";
  selector?: ReferenceSelector;
  limit: number;
}

export type SceneQueryExpression = DescribeObjectQuery | OffsetLookupQuery | SearchObjectsQuery | ListEventsQuery;

export interface SceneQueryPlan {
  sourceText: string;
  expression: SceneQueryExpression;
  diagnostics: string[];
}

