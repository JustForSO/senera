import { compileSceneMemoryFromDocument } from "@/compiler/SceneDocumentCompiler";
import { parseSceneMemory, type EventRecord, type SceneMemory } from "@/spatial/SpatialIr";

export const DemoSceneDocument = {
  documentId: "DemoControlPanel",
  viewport: {
    width: 960,
    height: 560,
    viewBox: {
      x: 0,
      y: 0,
      width: 960,
      height: 560
    }
  },
  metadata: {
    source: "demo-json",
    mode: "middleware"
  },
  runtime: {
    search: {
      defaultLimit: 6,
      exactFieldBoost: 0.45,
      containmentBoost: 0.25,
      specificityWeight: 1.2
    },
    spatial: {
      cellDensityFactor: 2.4,
      minCellSize: 56,
      maxCellSize: 176,
      neighborhoodRadius: 1,
      offsetDirectHitLimit: 5,
      offsetNearestLimit: 3,
      defaultOffsetDistance: 40
    },
    events: {
      objectLimit: 12,
      sceneLimit: 32
    }
  },
  nodes: [
    {
      id: "Ref#Panel",
      label: "Control Panel",
      role: "Container",
      geometry: { kind: "Rect", x: 60, y: 40, width: 840, height: 460 },
      style: { fill: "#0f172a", stroke: "#475569", strokeWidth: 4 },
      render: {
        cornerRadius: 28,
        zIndex: -20,
        label: { visibility: "Hidden" }
      },
      behavior: {
        traits: ["container"],
        searchableText: ["panel shell", "control surface"],
        spatialTarget: false
      }
    },
    {
      id: "Ref#Power",
      label: "Power Switch",
      role: "Switch",
      geometry: { kind: "Rect", x: 140, y: 140, width: 88, height: 88 },
      style: { fill: "#f59e0b", stroke: "#fef3c7", strokeWidth: 4 },
      render: { cornerRadius: 16 },
      behavior: {
        searchableText: ["main power", "toggle switch"]
      }
    },
    {
      id: "Ref#Fuse",
      label: "Fuse Module",
      role: "Module",
      geometry: { kind: "Rect", x: 286, y: 128, width: 96, height: 112 },
      style: { fill: "#1d4ed8", stroke: "#bfdbfe", strokeWidth: 4 },
      render: { cornerRadius: 14 },
      behavior: {
        searchableText: ["fuse unit", "protection module"]
      }
    },
    {
      id: "Ref#Status",
      label: "Status Lamp",
      role: "Indicator",
      geometry: { kind: "Circle", cx: 472, cy: 184, r: 34 },
      style: { fill: "#22c55e", stroke: "#dcfce7", strokeWidth: 4 },
      behavior: {
        searchableText: ["green lamp", "status indicator"]
      }
    },
    {
      id: "Ref#Alarm",
      label: "Alarm Panel",
      role: "Panel",
      geometry: { kind: "Rect", x: 570, y: 122, width: 180, height: 124 },
      style: { fill: "#991b1b", stroke: "#fecaca", strokeWidth: 4 },
      render: { cornerRadius: 22 },
      behavior: {
        searchableText: ["alarm module", "warning panel"]
      }
    },
    {
      id: "Ref#Port",
      label: "Output Port",
      role: "Port",
      geometry: { kind: "Rect", x: 742, y: 308, width: 108, height: 96 },
      style: { fill: "#0f766e", stroke: "#ccfbf1", strokeWidth: 4 },
      render: { cornerRadius: 18 },
      behavior: {
        searchableText: ["output terminal", "port"]
      }
    }
  ],
  links: [
    {
      id: "Relation#PowerToFuse",
      type: "flows-to",
      sourceId: "Ref#Power",
      targetId: "Ref#Fuse",
      visual: {
        id: "Ref#PowerToFusePath",
        label: "Power Link",
        role: "Connector",
        geometry: { kind: "Line", x1: 228, y1: 184, x2: 286, y2: 184 },
        style: { stroke: "#e2e8f0", strokeWidth: 8, fill: "none", strokeLinecap: "round" },
        render: { zIndex: 20, label: { visibility: "Hidden" } },
        behavior: {
          traits: ["connector"],
          searchable: false,
          eventTarget: false
        }
      }
    },
    {
      id: "Relation#FuseToStatus",
      type: "flows-to",
      sourceId: "Ref#Fuse",
      targetId: "Ref#Status",
      visual: {
        id: "Ref#FuseToStatusPath",
        label: "Status Link",
        role: "Connector",
        geometry: { kind: "Line", x1: 382, y1: 184, x2: 438, y2: 184 },
        style: { stroke: "#e2e8f0", strokeWidth: 8, fill: "none", strokeLinecap: "round" },
        render: { zIndex: 20, label: { visibility: "Hidden" } },
        behavior: {
          traits: ["connector"],
          searchable: false,
          eventTarget: false
        }
      }
    },
    {
      id: "Relation#StatusToAlarm",
      type: "flows-to",
      sourceId: "Ref#Status",
      targetId: "Ref#Alarm",
      visual: {
        id: "Ref#StatusToAlarmPath",
        label: "Alarm Link",
        role: "Connector",
        geometry: {
          kind: "Path",
          d: "M 506 184 C 534 184, 548 184, 570 184",
          points: [
            { x: 506, y: 184 },
            { x: 534, y: 184 },
            { x: 548, y: 184 },
            { x: 570, y: 184 }
          ]
        },
        style: { stroke: "#e2e8f0", strokeWidth: 8, fill: "none", strokeLinecap: "round", strokeLinejoin: "round" },
        render: { zIndex: 20, label: { visibility: "Hidden" } },
        behavior: {
          traits: ["connector"],
          searchable: false,
          eventTarget: false
        }
      }
    },
    {
      id: "Relation#AlarmToPort",
      type: "flows-to",
      sourceId: "Ref#Alarm",
      targetId: "Ref#Port",
      visual: {
        id: "Ref#AlarmToPortPath",
        label: "Output Route",
        role: "Connector",
        geometry: {
          kind: "Path",
          d: "M 660 246 C 700 266, 722 286, 742 336",
          points: [
            { x: 660, y: 246 },
            { x: 700, y: 266 },
            { x: 722, y: 286 },
            { x: 742, y: 336 }
          ]
        },
        style: { stroke: "#e2e8f0", strokeWidth: 8, fill: "none", strokeLinecap: "round", strokeLinejoin: "round" },
        render: { zIndex: 20, label: { visibility: "Hidden" } },
        behavior: {
          traits: ["connector"],
          searchable: false,
          eventTarget: false
        }
      }
    }
  ],
  events: [
    {
      id: "Event#PowerToggle",
      type: "Toggle",
      time: "2026-04-01T09:00:00Z",
      title: "Power switch toggled",
      summary: "Power switch toggled to on.",
      targetIds: ["Ref#Power"],
      stateChanges: [{ objectId: "Ref#Power", property: "state", nextValue: "on" }]
    },
    {
      id: "Event#FuseEngaged",
      type: "StateChange",
      time: "2026-04-01T09:00:02Z",
      title: "Fuse module engaged",
      summary: "Fuse module accepted incoming current.",
      targetIds: ["Ref#Fuse"],
      stateChanges: [{ objectId: "Ref#Fuse", property: "state", nextValue: "engaged" }]
    },
    {
      id: "Event#StatusGreen",
      type: "Indicator",
      time: "2026-04-01T09:00:04Z",
      title: "Status lamp turned green",
      summary: "Status lamp turned green.",
      targetIds: ["Ref#Status"],
      stateChanges: [{ objectId: "Ref#Status", property: "state", nextValue: "green" }]
    },
    {
      id: "Event#AlarmIdle",
      type: "PanelState",
      time: "2026-04-01T09:00:05Z",
      title: "Alarm entered idle mode",
      summary: "Alarm panel entered idle watch mode.",
      targetIds: ["Ref#Alarm"],
      stateChanges: [{ objectId: "Ref#Alarm", property: "mode", nextValue: "idle" }]
    }
  ]
} as const;

let cachedSceneMemory: SceneMemory | undefined;

export function buildDemoSceneMemory(): SceneMemory {
  if (!cachedSceneMemory) {
    cachedSceneMemory = parseSceneMemory(compileSceneMemoryFromDocument(DemoSceneDocument));
  }

  return cachedSceneMemory;
}

export function sortEventsByTime(events: EventRecord[]): EventRecord[] {
  return [...events].sort((first, second) => first.time.localeCompare(second.time));
}

export function getEventsForObject(events: EventRecord[], objectId: string): EventRecord[] {
  return sortEventsByTime(
    events.filter(
      (eventRecord) =>
        eventRecord.targetId === objectId ||
        eventRecord.targetIds.includes(objectId) ||
        eventRecord.stateChanges.some((stateChange) => stateChange.objectId === objectId)
    )
  );
}
