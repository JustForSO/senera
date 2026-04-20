import { XMLParser } from "fast-xml-parser";
import { makeAbsolute, parseSVG } from "svg-path-parser";

import { buildReferenceId, ensureUniqueReferenceId } from "@/spatial/ObjectReference";
import { parseSceneIr, type Geometry, type Point, type SceneIr, type SceneObject } from "@/spatial/SpatialIr";
import { applyMatrixToPoint, IdentityMatrix, parseTransformList, type SvgMatrix } from "@/compiler/SvgTransform";

type XmlNode = Record<string, unknown>;

export interface SvgImportOptions {
  sceneId?: string;
}

const SupportedSvgElements = new Set(["rect", "circle", "ellipse", "line", "polygon", "polyline", "path"]);

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: ""
});

function multiplyMatrices(first: SvgMatrix, second: SvgMatrix): SvgMatrix {
  return [
    first[0] * second[0] + first[2] * second[1],
    first[1] * second[0] + first[3] * second[1],
    first[0] * second[2] + first[2] * second[3],
    first[1] * second[2] + first[3] * second[3],
    first[0] * second[4] + first[2] * second[5] + first[4],
    first[1] * second[4] + first[3] * second[5] + first[5]
  ];
}

function toNodeArray(node: unknown): XmlNode[] {
  if (Array.isArray(node)) {
    return node.filter((value): value is XmlNode => typeof value === "object" && value !== null);
  }

  if (typeof node === "object" && node !== null) {
    return [node as XmlNode];
  }

  return [];
}

function readNumber(value: unknown, fallback = 0): number {
  const numericValue = typeof value === "number" ? value : typeof value === "string" ? Number.parseFloat(value) : Number.NaN;
  return Number.isFinite(numericValue) ? numericValue : fallback;
}

function parsePoints(rawPoints: string): Point[] {
  return rawPoints
    .trim()
    .split(/\s+/)
    .flatMap((entry) => {
      const [rawX, rawY] = entry.split(",");
      const x = Number.parseFloat(rawX ?? "");
      const y = Number.parseFloat(rawY ?? "");
      return Number.isFinite(x) && Number.isFinite(y) ? [{ x, y }] : [];
    });
}

function samplePathPoints(pathData: string): Point[] {
  const commands = makeAbsolute(parseSVG(pathData));
  const points: Point[] = [];
  let currentX = 0;
  let currentY = 0;
  let startX = 0;
  let startY = 0;

  for (const command of commands) {
    switch (command.code) {
      case "M":
        startX = command.x;
        startY = command.y;
      case "L":
      case "T":
        currentX = command.x;
        currentY = command.y;
        points.push({ x: currentX, y: currentY });
        break;
      case "H":
        currentX = command.x;
        points.push({ x: currentX, y: currentY });
        break;
      case "V":
        currentY = command.y;
        points.push({ x: currentX, y: currentY });
        break;
      case "C":
        points.push({ x: command.x1, y: command.y1 }, { x: command.x2, y: command.y2 }, { x: command.x, y: command.y });
        currentX = command.x;
        currentY = command.y;
        break;
      case "S":
      case "Q":
        points.push({ x: command.x2 ?? command.x1, y: command.y2 ?? command.y1 }, { x: command.x, y: command.y });
        currentX = command.x;
        currentY = command.y;
        break;
      case "A":
        points.push({ x: currentX, y: currentY }, { x: command.x, y: command.y });
        currentX = command.x;
        currentY = command.y;
        break;
      case "Z":
        points.push({ x: startX, y: startY });
        currentX = startX;
        currentY = startY;
        break;
      default:
        break;
    }
  }

  return points.length > 0 ? points : [{ x: 0, y: 0 }];
}

function applyMatrixToGeometry(geometry: Geometry, matrix: SvgMatrix): Geometry {
  const mapPoints = (points: Point[]) => points.map((point) => applyMatrixToPoint(point, matrix));

  switch (geometry.kind) {
    case "Rect":
      return {
        kind: "Polygon",
        points: mapPoints([
          { x: geometry.x, y: geometry.y },
          { x: geometry.x + geometry.width, y: geometry.y },
          { x: geometry.x + geometry.width, y: geometry.y + geometry.height },
          { x: geometry.x, y: geometry.y + geometry.height }
        ])
      };
    case "Circle": {
      const center = applyMatrixToPoint({ x: geometry.cx, y: geometry.cy }, matrix);
      const horizontal = applyMatrixToPoint({ x: geometry.cx + geometry.r, y: geometry.cy }, matrix);
      const vertical = applyMatrixToPoint({ x: geometry.cx, y: geometry.cy + geometry.r }, matrix);
      return {
        kind: "Ellipse",
        cx: center.x,
        cy: center.y,
        rx: Math.hypot(horizontal.x - center.x, horizontal.y - center.y),
        ry: Math.hypot(vertical.x - center.x, vertical.y - center.y)
      };
    }
    case "Ellipse": {
      const center = applyMatrixToPoint({ x: geometry.cx, y: geometry.cy }, matrix);
      const horizontal = applyMatrixToPoint({ x: geometry.cx + geometry.rx, y: geometry.cy }, matrix);
      const vertical = applyMatrixToPoint({ x: geometry.cx, y: geometry.cy + geometry.ry }, matrix);
      return {
        kind: "Ellipse",
        cx: center.x,
        cy: center.y,
        rx: Math.hypot(horizontal.x - center.x, horizontal.y - center.y),
        ry: Math.hypot(vertical.x - center.x, vertical.y - center.y)
      };
    }
    case "Line": {
      const start = applyMatrixToPoint({ x: geometry.x1, y: geometry.y1 }, matrix);
      const end = applyMatrixToPoint({ x: geometry.x2, y: geometry.y2 }, matrix);
      return { kind: "Line", x1: start.x, y1: start.y, x2: end.x, y2: end.y };
    }
    case "Polygon":
      return { kind: "Polygon", points: mapPoints(geometry.points) };
    case "Polyline":
      return { kind: "Polyline", points: mapPoints(geometry.points) };
    case "Path":
      return { kind: "Path", d: geometry.d, points: mapPoints(geometry.points) };
  }
}

function toGeometry(tagName: string, node: XmlNode): Geometry | undefined {
  switch (tagName) {
    case "rect":
      return { kind: "Rect", x: readNumber(node.x), y: readNumber(node.y), width: readNumber(node.width), height: readNumber(node.height) };
    case "circle":
      return { kind: "Circle", cx: readNumber(node.cx), cy: readNumber(node.cy), r: readNumber(node.r) };
    case "ellipse":
      return { kind: "Ellipse", cx: readNumber(node.cx), cy: readNumber(node.cy), rx: readNumber(node.rx), ry: readNumber(node.ry) };
    case "line":
      return { kind: "Line", x1: readNumber(node.x1), y1: readNumber(node.y1), x2: readNumber(node.x2), y2: readNumber(node.y2) };
    case "polygon":
      return { kind: "Polygon", points: parsePoints(String(node.points ?? "")) };
    case "polyline":
      return { kind: "Polyline", points: parsePoints(String(node.points ?? "")) };
    case "path": {
      const d = String(node.d ?? "");
      return d ? { kind: "Path", d, points: samplePathPoints(d) } : undefined;
    }
    default:
      return undefined;
  }
}

function toSceneObject(tagName: string, node: XmlNode, usedIds: Set<string>, inheritedMatrix: SvgMatrix): SceneObject | undefined {
  if (node.display === "none") {
    return undefined;
  }

  const baseGeometry = toGeometry(tagName, node);
  if (!baseGeometry) {
    return undefined;
  }

  const localMatrix = parseTransformList(typeof node.transform === "string" ? node.transform : undefined);
  const mergedMatrix = multiplyMatrices(inheritedMatrix, localMatrix);
  const geometry = applyMatrixToGeometry(baseGeometry, mergedMatrix);
  const sourceId = typeof node.id === "string" ? node.id : undefined;
  const label = typeof node["data-label"] === "string" ? node["data-label"] : typeof node["aria-label"] === "string" ? node["aria-label"] : undefined;
  const role = typeof node["data-role"] === "string" ? node["data-role"] : undefined;

  return {
    id: ensureUniqueReferenceId(buildReferenceId(sourceId ?? label ?? role ?? tagName), usedIds),
    label,
    role,
    geometry,
    style: {
      fill: typeof node.fill === "string" ? node.fill : "none",
      stroke: typeof node.stroke === "string" ? node.stroke : "none",
      strokeWidth: readNumber(node["stroke-width"], 1),
      opacity: readNumber(node.opacity, 1)
    },
    metadata: { tagName, rx: node.rx, ry: node.ry },
    source: { kind: "SvgElement", sourceId }
  };
}

function visitNodes(parentNode: XmlNode, usedIds: Set<string>, inheritedMatrix: SvgMatrix, objects: SceneObject[]): void {
  for (const [tagName, child] of Object.entries(parentNode)) {
    if (tagName === "g") {
      for (const groupNode of toNodeArray(child)) {
        const groupMatrix = parseTransformList(typeof groupNode.transform === "string" ? groupNode.transform : undefined);
        visitNodes(groupNode, usedIds, multiplyMatrices(inheritedMatrix, groupMatrix), objects);
      }
      continue;
    }

    if (!SupportedSvgElements.has(tagName)) {
      continue;
    }

    for (const node of toNodeArray(child)) {
      const sceneObject = toSceneObject(tagName, node, usedIds, inheritedMatrix);
      if (sceneObject) {
        objects.push(sceneObject);
      }
    }
  }
}

function parseViewBox(rawViewBox: unknown) {
  if (typeof rawViewBox !== "string") {
    return undefined;
  }

  const values = rawViewBox
    .split(/[\s,]+/)
    .map((value) => Number.parseFloat(value))
    .filter((value) => Number.isFinite(value));

  return values.length === 4 ? { x: values[0]!, y: values[1]!, width: values[2]!, height: values[3]! } : undefined;
}

export function importSceneFromSvg(svgText: string, options: SvgImportOptions = {}): SceneIr {
  const parsed = parser.parse(svgText) as { svg?: XmlNode };
  const svgNode = parsed.svg;
  if (!svgNode) {
    throw new Error("SVG root element was not found.");
  }

  const objects: SceneObject[] = [];
  visitNodes(svgNode, new Set<string>(), IdentityMatrix, objects);

  return parseSceneIr({
    sceneId: options.sceneId ?? "ImportedScene",
    viewport: {
      width: readNumber(svgNode.width, 1024),
      height: readNumber(svgNode.height, 768),
      viewBox: parseViewBox(svgNode.viewBox)
    },
    objects,
    relations: []
  });
}

