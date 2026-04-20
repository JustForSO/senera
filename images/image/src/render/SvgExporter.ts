import { compareSceneObjectsForRender, resolveObjectCornerRadius } from "@/spatial/ObjectSemantics";
import type { Geometry, SceneIr, SceneObject } from "@/spatial/SpatialIr";

function escapeAttribute(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("\"", "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function styleAttributes(sceneObject: SceneObject): string {
  const attributes: string[] = [`id="${escapeAttribute(sceneObject.id)}"`];

  if (sceneObject.label) {
    attributes.push(`data-label="${escapeAttribute(sceneObject.label)}"`);
  }

  if (sceneObject.role) {
    attributes.push(`data-role="${escapeAttribute(sceneObject.role)}"`);
  }

  if (sceneObject.style?.fill) {
    attributes.push(`fill="${escapeAttribute(sceneObject.style.fill)}"`);
  }

  if (sceneObject.style?.stroke) {
    attributes.push(`stroke="${escapeAttribute(sceneObject.style.stroke)}"`);
  }

  if (sceneObject.style?.strokeWidth !== undefined) {
    attributes.push(`stroke-width="${sceneObject.style.strokeWidth}"`);
  }

  if (sceneObject.style?.strokeDasharray) {
    attributes.push(`stroke-dasharray="${escapeAttribute(sceneObject.style.strokeDasharray)}"`);
  }

  if (sceneObject.style?.strokeLinecap) {
    attributes.push(`stroke-linecap="${sceneObject.style.strokeLinecap}"`);
  }

  if (sceneObject.style?.strokeLinejoin) {
    attributes.push(`stroke-linejoin="${sceneObject.style.strokeLinejoin}"`);
  }

  if (sceneObject.style?.opacity !== undefined) {
    attributes.push(`opacity="${sceneObject.style.opacity}"`);
  }

  return attributes.join(" ");
}

function pointsAttribute(geometry: Extract<Geometry, { points: unknown }>): string {
  return geometry.points.map((point) => `${point.x},${point.y}`).join(" ");
}

function geometryToSvgNode(sceneObject: SceneObject): string {
  const sharedAttributes = styleAttributes(sceneObject);
  const cornerRadius = resolveObjectCornerRadius(sceneObject);

  switch (sceneObject.geometry.kind) {
    case "Rect": {
      const roundedAttributes = cornerRadius !== undefined ? ` rx="${cornerRadius}" ry="${cornerRadius}"` : "";
      return `<rect ${sharedAttributes} x="${sceneObject.geometry.x}" y="${sceneObject.geometry.y}" width="${sceneObject.geometry.width}" height="${sceneObject.geometry.height}"${roundedAttributes} />`;
    }
    case "Circle":
      return `<circle ${sharedAttributes} cx="${sceneObject.geometry.cx}" cy="${sceneObject.geometry.cy}" r="${sceneObject.geometry.r}" />`;
    case "Ellipse":
      return `<ellipse ${sharedAttributes} cx="${sceneObject.geometry.cx}" cy="${sceneObject.geometry.cy}" rx="${sceneObject.geometry.rx}" ry="${sceneObject.geometry.ry}" />`;
    case "Line":
      return `<line ${sharedAttributes} x1="${sceneObject.geometry.x1}" y1="${sceneObject.geometry.y1}" x2="${sceneObject.geometry.x2}" y2="${sceneObject.geometry.y2}" />`;
    case "Polygon":
      return `<polygon ${sharedAttributes} points="${pointsAttribute(sceneObject.geometry)}" />`;
    case "Polyline":
      return `<polyline ${sharedAttributes} points="${pointsAttribute(sceneObject.geometry)}" />`;
    case "Path":
      return `<path ${sharedAttributes} d="${escapeAttribute(sceneObject.geometry.d)}" />`;
  }
}

export function exportSceneToSvgString(scene: SceneIr): string {
  const viewBox = scene.viewport.viewBox
    ? `${scene.viewport.viewBox.x} ${scene.viewport.viewBox.y} ${scene.viewport.viewBox.width} ${scene.viewport.viewBox.height}`
    : `0 0 ${scene.viewport.width} ${scene.viewport.height}`;

  const body = [...scene.objects].sort(compareSceneObjectsForRender).map(geometryToSvgNode).join("\n  ");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${scene.viewport.width}" height="${scene.viewport.height}" viewBox="${viewBox}">\n  ${body}\n</svg>`;
}
