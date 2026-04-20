import type { Direction } from "@/spatial/GeometryMath";

export const QueryDirectionByToken = new Map<string, Direction>([
  ["right", "Right"],
  ["left", "Left"],
  ["above", "Above"],
  ["below", "Below"]
]);

export const QueryCanonicalTokenMap = new Map<string, string>([
  ["event", "events"],
  ["events", "events"],
  ["history", "history"],
  ["happened", "history"],
  ["show", "show"],
  ["all", "all"],
  ["timeline", "timeline"],
  ["right", "right"],
  ["left", "left"],
  ["above", "above"],
  ["below", "below"],
  ["事件", "events"],
  ["历史", "history"],
  ["发生过什么", "history"],
  ["所有事件", "all-events"],
  ["事件时间线", "event-timeline"],
  ["右边", "right"],
  ["左边", "left"],
  ["上边", "above"],
  ["上方", "above"],
  ["下边", "below"],
  ["下方", "below"]
]);
