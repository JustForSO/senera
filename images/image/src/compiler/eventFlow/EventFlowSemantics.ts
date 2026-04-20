import { toPascalToken } from "@/spatial/ObjectReference";

import type { EventFlowRecord, RoleProfile } from "./EventFlowTypes";

const RoleProfiles: RoleProfile[] = [
  {
    role: "Actor",
    track: 0,
    geometryKind: "Circle",
    fill: "#0f766e",
    stroke: "#ccfbf1",
    keywords: ["user", "operator", "actor", "client", "agent", "system", "用户", "操作员", "系统", "智能体"]
  },
  {
    role: "Command",
    track: 1,
    geometryKind: "Rect",
    fill: "#4338ca",
    stroke: "#c7d2fe",
    keywords: ["command", "instruction", "task", "cmd", "命令", "指令", "任务"]
  },
  {
    role: "Switch",
    track: 1,
    geometryKind: "Rect",
    fill: "#d97706",
    stroke: "#fde68a",
    keywords: ["switch", "toggle", "button", "power", "开关", "按钮", "电源"]
  },
  {
    role: "Module",
    track: 2,
    geometryKind: "Rect",
    fill: "#1d4ed8",
    stroke: "#bfdbfe",
    keywords: ["module", "engine", "processor", "worker", "controller", "模块", "引擎", "处理器", "控制器"]
  },
  {
    role: "Service",
    track: 3,
    geometryKind: "Rect",
    fill: "#0f766e",
    stroke: "#99f6e4",
    keywords: ["service", "server", "api", "gateway", "服务", "接口", "网关", "服务器"]
  },
  {
    role: "Indicator",
    track: 4,
    geometryKind: "Circle",
    fill: "#16a34a",
    stroke: "#dcfce7",
    keywords: ["indicator", "lamp", "light", "status", "signal", "指示", "状态灯", "灯"]
  },
  {
    role: "Port",
    track: 4,
    geometryKind: "Rect",
    fill: "#0369a1",
    stroke: "#bae6fd",
    keywords: ["port", "channel", "input", "output", "terminal", "端口", "通道", "输入", "输出"]
  },
  {
    role: "Alert",
    track: 5,
    geometryKind: "Ellipse",
    fill: "#991b1b",
    stroke: "#fecaca",
    keywords: ["alert", "alarm", "warning", "incident", "告警", "报警", "预警"]
  },
  {
    role: "State",
    track: 6,
    geometryKind: "Ellipse",
    fill: "#475569",
    stroke: "#cbd5e1",
    keywords: ["state", "mode", "status", "retry", "idle", "error", "active", "inactive", "状态", "模式", "重试", "空闲", "异常"]
  },
  {
    role: "Entity",
    track: 2,
    geometryKind: "Rect",
    fill: "#334155",
    stroke: "#cbd5e1",
    keywords: []
  }
];

const StateLikeValues = new Set([
  "active",
  "inactive",
  "idle",
  "retry",
  "running",
  "stopped",
  "open",
  "closed",
  "on",
  "off",
  "error",
  "warning",
  "green",
  "red",
  "yellow",
  "normal",
  "异常",
  "正常",
  "开启",
  "关闭",
  "运行",
  "停止",
  "空闲",
  "重试",
  "错误"
]);

export function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

export function normalizeEntityLabel(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }

  const normalized = normalizeWhitespace(value).replace(/^[\-–—:|]+|[\-–—:|.]+$/g, "").trim();
  return normalized.length > 0 ? normalized : undefined;
}

export function entityKey(label: string): string {
  return normalizeWhitespace(label).toLowerCase();
}

export function normalizeActionType(action: string): string {
  const normalized = normalizeWhitespace(action).toLowerCase();

  if (/(trigger|invoke|activate|dispatch|触发|调用|激活)/.test(normalized)) {
    return "Trigger";
  }

  if (/(request|请求)/.test(normalized)) {
    return "Request";
  }

  if (/(send|发送|emit)/.test(normalized)) {
    return "Send";
  }

  if (/(connect|link|route|连接|链路)/.test(normalized)) {
    return "Connect";
  }

  if (/(return|respond|返回|响应)/.test(normalized)) {
    return "Return";
  }

  if (/(enter|进入)/.test(normalized)) {
    return "EnterState";
  }

  if (/(become|change|turn|变为|切换|改变)/.test(normalized)) {
    return "StateChange";
  }

  if (/(raise|alert|alarm|告警|报警|warning)/.test(normalized)) {
    return "Alert";
  }

  if (/(toggle|switch|open|close|切换|打开|关闭)/.test(normalized)) {
    return "Toggle";
  }

  if (/(set|设置)/.test(normalized)) {
    return "SetState";
  }

  return toPascalToken(action);
}

export function inferStateKey(action: string, stateValue: string): string {
  const normalizedAction = normalizeActionType(action);
  const normalizedValue = normalizeWhitespace(stateValue).toLowerCase();

  if (normalizedAction === "Return" || normalizedValue.includes("error") || normalizedValue.includes("异常")) {
    return "status";
  }

  if (normalizedValue.includes("idle") || normalizedValue.includes("retry") || normalizedValue.includes("mode") || normalizedValue.includes("空闲") || normalizedValue.includes("重试")) {
    return "mode";
  }

  if (normalizedAction === "Toggle" && /(on|off|开启|关闭)/.test(normalizedValue)) {
    return "state";
  }

  return "state";
}

export function looksLikeEntityLabel(label: string, explicitRole?: string): boolean {
  if (explicitRole) {
    return true;
  }

  if (/^Ref#[A-Za-z0-9]+$/.test(label)) {
    return true;
  }

  if (/[A-Z].*[A-Z]/.test(label) || /\d/.test(label)) {
    return true;
  }

  const lower = normalizeWhitespace(label).toLowerCase();
  if (StateLikeValues.has(lower)) {
    return false;
  }

  return RoleProfiles.some((profile) => profile.keywords.some((keyword) => lower.includes(keyword)));
}

export function classifyObjectKind(record: EventFlowRecord): "entity" | "state" | "none" {
  const objectLabel = normalizeEntityLabel(record.object);
  if (!objectLabel) {
    return "none";
  }

  if (record.stateKey || record.stateValue) {
    return looksLikeEntityLabel(objectLabel, record.objectRole) ? "entity" : "state";
  }

  const actionType = normalizeActionType(record.action);
  if (["EnterState", "StateChange", "Return", "SetState", "Toggle"].includes(actionType) && !looksLikeEntityLabel(objectLabel, record.objectRole)) {
    return "state";
  }

  return "entity";
}

export function resolveRole(label: string, explicitRoles: Set<string>): string {
  const explicitRole = [...explicitRoles][0];
  if (explicitRole) {
    return explicitRole;
  }

  const normalizedLabel = normalizeWhitespace(label).toLowerCase();
  for (const profile of RoleProfiles) {
    if (profile.keywords.some((keyword) => normalizedLabel.includes(keyword))) {
      return profile.role;
    }
  }

  return "Entity";
}

export function getRoleProfile(role: string): RoleProfile {
  return RoleProfiles.find((profile) => profile.role.toLowerCase() === role.toLowerCase()) ?? RoleProfiles[RoleProfiles.length - 1]!;
}
