import { bboxFromGeometry } from "../GeometryMath.js";
import { buildReferenceId, ensureUniqueReferenceId } from "../ObjectReference.js";

import { getRoleProfile, normalizeEntityLabel, normalizeWhitespace, resolveRole } from "./EventFlowSemantics.js";

function clamp(value, minValue, maxValue) {
  return Math.min(Math.max(value, minValue), maxValue);
}

function createGeometry(profile, x, y, width, height) {
  switch (profile.geometryKind) {
    case "Circle": {
      const radius = clamp(Math.max(width, height) / 2, 36, 72);
      return { kind: "Circle", cx: x + radius, cy: y + radius, r: radius };
    }
    case "Ellipse":
      return { kind: "Ellipse", cx: x + width / 2, cy: y + height / 2, rx: width / 2, ry: height / 2 };
    case "Rect":
      return { kind: "Rect", x, y, width, height };
  }
}

function buildObjectStyle(profile) {
  return {
    fill: profile.fill,
    stroke: profile.stroke,
    strokeWidth: 4,
    opacity: 1
  };
}

export function synthesizeObjects(entities, relationKeys) {
  const usedIds = new Set();
  const relationCountByKey = new Map();

  for (const relation of relationKeys) {
    const subjectStats = relationCountByKey.get(relation.subjectKey) ?? { incoming: 0, outgoing: 0 };
    subjectStats.outgoing += 1;
    relationCountByKey.set(relation.subjectKey, subjectStats);

    const objectStats = relationCountByKey.get(relation.objectKey) ?? { incoming: 0, outgoing: 0 };
    objectStats.incoming += 1;
    relationCountByKey.set(relation.objectKey, objectStats);
  }

  const sortedEntities = [...entities].sort((first, second) => {
    const firstStats = relationCountByKey.get(first.key) ?? { incoming: 0, outgoing: 0 };
    const secondStats = relationCountByKey.get(second.key) ?? { incoming: 0, outgoing: 0 };
    const firstDegree = firstStats.incoming + firstStats.outgoing;
    const secondDegree = secondStats.incoming + secondStats.outgoing;

    return first.firstMentionIndex - second.firstMentionIndex || secondDegree - firstDegree || first.label.localeCompare(second.label);
  });

  const horizontalGap = 180;
  const verticalGap = 130;
  const leftPadding = 80;
  const topPadding = 80;

  return sortedEntities.map((entity, index) => {
    const role = resolveRole(entity.label, entity.explicitRoles);
    const profile = getRoleProfile(role);
    const width = clamp(92 + entity.label.length * 6, 92, 220);
    const height = profile.geometryKind === "Rect" ? 84 : 88;
    const x = leftPadding + index * horizontalGap;
    const y = topPadding + profile.track * verticalGap;
    const geometry = createGeometry(profile, x, y, width, height);

    return {
      id: ensureUniqueReferenceId(buildReferenceId(entity.label), usedIds),
      label: entity.label,
      role,
      geometry,
      style: buildObjectStyle(profile),
      metadata: {
        compiler: "EventFlowCompiler",
        mentionCount: entity.mentionCount,
        firstMentionIndex: entity.firstMentionIndex
      },
      source: {
        kind: "EventFlowEntity",
        sourceId: entity.label
      }
    };
  });
}

export function buildSummary(record, objectKind) {
  if (record.summary) {
    return record.summary;
  }

  const subject = normalizeEntityLabel(record.subject) ?? "Unknown";
  const action = normalizeWhitespace(record.action);
  const object = normalizeEntityLabel(record.object);

  if (objectKind === "state" && object) {
    return `${subject} ${action} ${object}.`;
  }

  if (object) {
    return `${subject} ${action} ${object}.`;
  }

  return `${subject} ${action}.`;
}

export function computeViewportFromObjects(objects) {
  const viewportBounds = objects.reduce(
    (accumulator, sceneObject) => {
      const bbox = bboxFromGeometry(sceneObject.geometry);
      return {
        maxX: Math.max(accumulator.maxX, bbox.x + bbox.width),
        maxY: Math.max(accumulator.maxY, bbox.y + bbox.height)
      };
    },
    { maxX: 0, maxY: 0 }
  );

  return {
    width: Math.max(960, Math.ceil(viewportBounds.maxX + 120)),
    height: Math.max(560, Math.ceil(viewportBounds.maxY + 120))
  };
}
