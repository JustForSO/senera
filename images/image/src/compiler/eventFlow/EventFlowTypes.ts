export interface EventFlowRecord {
  time?: string | undefined;
  subject?: string | undefined;
  action: string;
  object?: string | undefined;
  target?: string | undefined;
  summary?: string | undefined;
  stateKey?: string | undefined;
  stateValue?: string | undefined;
  subjectRole?: string | undefined;
  objectRole?: string | undefined;
  metadata?: Record<string, unknown> | undefined;
}

export interface EventFlowCompileInput {
  sceneId?: string | undefined;
  records: EventFlowRecord[];
  viewport?: {
    width?: number | undefined;
    height?: number | undefined;
  } | undefined;
}

export interface RoleProfile {
  role: string;
  track: number;
  geometryKind: "Rect" | "Circle" | "Ellipse";
  fill: string;
  stroke: string;
  keywords: string[];
}

export interface EntityAccumulator {
  key: string;
  label: string;
  firstMentionIndex: number;
  mentionCount: number;
  explicitRoles: Set<string>;
  incoming: Set<string>;
  outgoing: Set<string>;
}
