import type { Point } from "@/spatial/SpatialIr";

export type SvgMatrix = [number, number, number, number, number, number];

export const IdentityMatrix: SvgMatrix = [1, 0, 0, 1, 0, 0];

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

function parseNumberList(rawValue: string): number[] {
  return rawValue
    .split(/[\s,]+/)
    .map((value) => value.trim())
    .filter(Boolean)
    .map(Number)
    .filter((value) => Number.isFinite(value));
}

export function parseTransformList(rawTransform?: string): SvgMatrix {
  if (!rawTransform) {
    return IdentityMatrix;
  }

  const transformPattern = /([a-zA-Z]+)\(([^)]+)\)/g;
  let currentMatrix = IdentityMatrix;

  for (const match of rawTransform.matchAll(transformPattern)) {
    const transformName = match[1] ?? "";
    const rawValues = match[2];
    const values = rawValues ? parseNumberList(rawValues) : [];
    let nextMatrix = IdentityMatrix;

    switch (transformName) {
      case "matrix":
        if (values.length === 6) {
          nextMatrix = [
            values[0] ?? 1,
            values[1] ?? 0,
            values[2] ?? 0,
            values[3] ?? 1,
            values[4] ?? 0,
            values[5] ?? 0
          ];
        }
        break;
      case "translate":
        nextMatrix = [1, 0, 0, 1, values[0] ?? 0, values[1] ?? 0];
        break;
      case "scale":
        nextMatrix = [values[0] ?? 1, 0, 0, values[1] ?? values[0] ?? 1, 0, 0];
        break;
      case "rotate": {
        const angleInRadians = ((values[0] ?? 0) * Math.PI) / 180;
        const cosine = Math.cos(angleInRadians);
        const sine = Math.sin(angleInRadians);
        const centerX = values[1] ?? 0;
        const centerY = values[2] ?? 0;
        nextMatrix = multiplyMatrices(
          multiplyMatrices([1, 0, 0, 1, centerX, centerY], [cosine, sine, -sine, cosine, 0, 0]),
          [1, 0, 0, 1, -centerX, -centerY]
        );
        break;
      }
      default:
        nextMatrix = IdentityMatrix;
        break;
    }

    currentMatrix = multiplyMatrices(currentMatrix, nextMatrix);
  }

  return currentMatrix;
}

export function applyMatrixToPoint(point: Point, matrix: SvgMatrix): Point {
  return {
    x: matrix[0] * point.x + matrix[2] * point.y + matrix[4],
    y: matrix[1] * point.x + matrix[3] * point.y + matrix[5]
  };
}

