import type { BBox, Geometry, Point, SceneObject } from "@/spatial/SpatialIr";

function clamp(value: number, minValue: number, maxValue: number): number {
  return Math.min(Math.max(value, minValue), maxValue);
}

export type Direction = "Right" | "Left" | "Above" | "Below";

export function bboxFromPoints(points: Point[]): BBox {
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);

  return {
    x: Math.min(...xs),
    y: Math.min(...ys),
    width: Math.max(...xs) - Math.min(...xs),
    height: Math.max(...ys) - Math.min(...ys)
  };
}

export function bboxFromGeometry(geometry: Geometry): BBox {
  switch (geometry.kind) {
    case "Rect":
      return { x: geometry.x, y: geometry.y, width: geometry.width, height: geometry.height };
    case "Circle":
      return { x: geometry.cx - geometry.r, y: geometry.cy - geometry.r, width: geometry.r * 2, height: geometry.r * 2 };
    case "Ellipse":
      return { x: geometry.cx - geometry.rx, y: geometry.cy - geometry.ry, width: geometry.rx * 2, height: geometry.ry * 2 };
    case "Line":
      return bboxFromPoints([
        { x: geometry.x1, y: geometry.y1 },
        { x: geometry.x2, y: geometry.y2 }
      ]);
    case "Polygon":
    case "Polyline":
    case "Path":
      return bboxFromPoints(geometry.points);
  }
}

export function centerFromGeometry(geometry: Geometry): Point {
  const bbox = bboxFromGeometry(geometry);
  return {
    x: bbox.x + bbox.width / 2,
    y: bbox.y + bbox.height / 2
  };
}

export function distanceBetweenPoints(first: Point, second: Point): number {
  return Math.hypot(second.x - first.x, second.y - first.y);
}

export function distanceBetweenObjects(first: SceneObject, second: SceneObject): number {
  return distanceBetweenPoints(centerFromGeometry(first.geometry), centerFromGeometry(second.geometry));
}

export function pointAtOffset(geometry: Geometry, direction: Direction, distance: number): Point {
  const bbox = bboxFromGeometry(geometry);
  const center = centerFromGeometry(geometry);

  switch (direction) {
    case "Right":
      return { x: bbox.x + bbox.width + distance, y: center.y };
    case "Left":
      return { x: bbox.x - distance, y: center.y };
    case "Above":
      return { x: center.x, y: bbox.y - distance };
    case "Below":
      return { x: center.x, y: bbox.y + bbox.height + distance };
  }
}

function pointInPolygon(point: Point, polygon: Point[]): boolean {
  let intersects = false;

  for (let currentIndex = 0, previousIndex = polygon.length - 1; currentIndex < polygon.length; previousIndex = currentIndex, currentIndex += 1) {
    const current = polygon[currentIndex]!;
    const previous = polygon[previousIndex]!;

    if (
      current.y > point.y !== previous.y > point.y &&
      point.x < ((previous.x - current.x) * (point.y - current.y)) / (previous.y - current.y) + current.x
    ) {
      intersects = !intersects;
    }
  }

  return intersects;
}

function segmentsFromPoints(points: Point[]): Array<[Point, Point]> {
  const segments: Array<[Point, Point]> = [];
  for (let index = 1; index < points.length; index += 1) {
    segments.push([points[index - 1]!, points[index]!]);
  }
  return segments;
}

function distanceToSegment(point: Point, start: Point, end: Point): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy;

  if (lengthSquared === 0) {
    return distanceBetweenPoints(point, start);
  }

  const projection = clamp(((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared, 0, 1);

  return distanceBetweenPoints(point, {
    x: start.x + projection * dx,
    y: start.y + projection * dy
  });
}

export function pointInGeometry(point: Point, geometry: Geometry, tolerance = 6): boolean {
  switch (geometry.kind) {
    case "Rect":
      return point.x >= geometry.x && point.x <= geometry.x + geometry.width && point.y >= geometry.y && point.y <= geometry.y + geometry.height;
    case "Circle":
      return distanceBetweenPoints(point, { x: geometry.cx, y: geometry.cy }) <= geometry.r;
    case "Ellipse": {
      if (geometry.rx === 0 || geometry.ry === 0) {
        return false;
      }
      const normalizedX = (point.x - geometry.cx) / geometry.rx;
      const normalizedY = (point.y - geometry.cy) / geometry.ry;
      return normalizedX * normalizedX + normalizedY * normalizedY <= 1;
    }
    case "Polygon":
      return pointInPolygon(point, geometry.points);
    case "Polyline":
      return segmentsFromPoints(geometry.points).some(([start, end]) => distanceToSegment(point, start, end) <= tolerance);
    case "Line":
      return distanceToSegment(point, { x: geometry.x1, y: geometry.y1 }, { x: geometry.x2, y: geometry.y2 }) <= tolerance;
    case "Path":
      return segmentsFromPoints(geometry.points).some(([start, end]) => distanceToSegment(point, start, end) <= tolerance);
  }
}

