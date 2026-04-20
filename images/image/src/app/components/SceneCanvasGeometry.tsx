import { bboxFromGeometry } from "@/spatial/GeometryMath";
import {
  compareSceneObjectsForRender,
  isLinearSceneObject,
  resolveObjectCornerRadius,
  resolveObjectLabelOffset,
  resolveObjectLabelText,
  shouldRenderObjectLabel
} from "@/spatial/ObjectSemantics";
import type { Geometry, Point, SceneObject } from "@/spatial/SpatialIr";

function labelPosition(geometry: Geometry, offset: Point): Point {
  const bounds = bboxFromGeometry(geometry);
  return {
    x: bounds.x + bounds.width / 2 + offset.x,
    y: bounds.y + offset.y
  };
}

function shapeSharedProps(sceneObject: SceneObject, selected: boolean, highlighted: boolean) {
  const linearGeometry = isLinearSceneObject(sceneObject);

  return {
    fill: linearGeometry ? "none" : sceneObject.style?.fill ?? "rgba(255,255,255,0.05)",
    stroke: highlighted ? "#f97316" : selected ? "#2563eb" : sceneObject.style?.stroke ?? "#334155",
    strokeWidth: highlighted || selected ? 6 : sceneObject.style?.strokeWidth ?? 2,
    strokeDasharray: sceneObject.style?.strokeDasharray,
    strokeLinecap: sceneObject.style?.strokeLinecap ?? "round",
    strokeLinejoin: sceneObject.style?.strokeLinejoin ?? "round",
    opacity: highlighted || selected ? 1 : sceneObject.style?.opacity ?? (linearGeometry ? 0.84 : 0.96),
    style: { cursor: "pointer" as const }
  };
}

export function SceneObjectVisual({
  sceneObject,
  selected,
  highlighted,
  onSelect
}: {
  sceneObject: SceneObject;
  selected: boolean;
  highlighted: boolean;
  onSelect: (objectId: string) => void;
}) {
  const sharedProps = {
    ...shapeSharedProps(sceneObject, selected, highlighted),
    onClick: () => onSelect(sceneObject.id)
  };
  const cornerRadius = resolveObjectCornerRadius(sceneObject);

  switch (sceneObject.geometry.kind) {
    case "Rect":
      return (
        <rect
          {...sharedProps}
          x={sceneObject.geometry.x}
          y={sceneObject.geometry.y}
          width={sceneObject.geometry.width}
          height={sceneObject.geometry.height}
          rx={cornerRadius}
          ry={cornerRadius}
        />
      );
    case "Circle":
      return <circle {...sharedProps} cx={sceneObject.geometry.cx} cy={sceneObject.geometry.cy} r={sceneObject.geometry.r} />;
    case "Ellipse":
      return <ellipse {...sharedProps} cx={sceneObject.geometry.cx} cy={sceneObject.geometry.cy} rx={sceneObject.geometry.rx} ry={sceneObject.geometry.ry} />;
    case "Line":
      return <line {...sharedProps} x1={sceneObject.geometry.x1} y1={sceneObject.geometry.y1} x2={sceneObject.geometry.x2} y2={sceneObject.geometry.y2} />;
    case "Polygon":
      return <polygon {...sharedProps} points={sceneObject.geometry.points.map((point) => `${point.x},${point.y}`).join(" ")} />;
    case "Polyline":
      return <polyline {...sharedProps} points={sceneObject.geometry.points.map((point) => `${point.x},${point.y}`).join(" ")} fill="none" />;
    case "Path":
      return <path {...sharedProps} d={sceneObject.geometry.d} fill="none" />;
  }
}

export function SceneObjectLabel({ sceneObject, emphasized = false }: { sceneObject: SceneObject; emphasized?: boolean }) {
  if (!shouldRenderObjectLabel(sceneObject, emphasized)) {
    return null;
  }

  const anchor = labelPosition(sceneObject.geometry, resolveObjectLabelOffset(sceneObject));

  return (
    <text
      x={anchor.x}
      y={anchor.y}
      textAnchor="middle"
      fill="#0f172a"
      fontSize="15"
      fontWeight="700"
      fontFamily="ui-sans-serif, system-ui, sans-serif"
      stroke="rgba(255, 255, 255, 0.96)"
      strokeWidth="7"
      paintOrder="stroke"
    >
      {resolveObjectLabelText(sceneObject)}
    </text>
  );
}

export function SceneObjectBoundsHighlight({ sceneObject }: { sceneObject: SceneObject }) {
  const bounds = bboxFromGeometry(sceneObject.geometry);

  return (
    <rect
      x={bounds.x - 10}
      y={bounds.y - 10}
      width={bounds.width + 20}
      height={bounds.height + 20}
      rx={24}
      fill="none"
      stroke="#2563eb"
      strokeDasharray="10 8"
      strokeWidth="3"
      opacity="0.88"
    />
  );
}

export function sortSceneObjectsForCanvas(sceneObjects: SceneObject[]): SceneObject[] {
  return [...sceneObjects].sort(compareSceneObjectsForRender);
}
