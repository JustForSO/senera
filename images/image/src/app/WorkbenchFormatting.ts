import type { BBox, Point } from "@/spatial/SpatialIr";

const CountFormatter = new Intl.NumberFormat();

export function formatCount(value: number): string {
  return CountFormatter.format(value);
}

export function formatNumber(value: number): string {
  if (Number.isInteger(value)) {
    return String(value);
  }

  return value.toFixed(1).replace(/\.0$/, "");
}

export function formatPoint(point: Point): string {
  return `(${formatNumber(point.x)}, ${formatNumber(point.y)})`;
}

export function formatBounds(bounds: BBox): string {
  return `x ${formatNumber(bounds.x)}, y ${formatNumber(bounds.y)}, w ${formatNumber(bounds.width)}, h ${formatNumber(bounds.height)}`;
}

export function formatPercent(value: number): string {
  return `${(value * 100).toFixed(2)}%`;
}

export function formatIsoClock(value: string): string {
  const separatorIndex = value.indexOf("T");
  if (separatorIndex < 0) {
    return value;
  }

  const timeSegment = value.slice(separatorIndex + 1, separatorIndex + 9);
  return timeSegment.length === 8 ? `${timeSegment} UTC` : value;
}

export function formatIsoDate(value: string): string {
  const separatorIndex = value.indexOf("T");
  return separatorIndex >= 0 ? value.slice(0, separatorIndex) : value;
}
