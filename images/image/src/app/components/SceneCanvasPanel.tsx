import { centerFromGeometry } from "@/spatial/GeometryMath";
import { formatPoint } from "@/app/WorkbenchFormatting";
import { SceneMemory, useSceneStore } from "@/store/SceneStore";
import { SceneObjectBoundsHighlight, SceneObjectLabel, SceneObjectVisual, sortSceneObjectsForCanvas } from "@/app/components/SceneCanvasGeometry";

const QueryModeLabelMap = {
  OffsetLookup: "偏移查找",
  ReferenceLookup: "引用定位",
  LabelSearch: "文本搜索",
  EventLookup: "事件查询"
} as const;

export default function SceneCanvasPanel() {
  const queryResult = useSceneStore((state) => state.queryResult);
  const selectedObjectId = useSceneStore((state) => state.selectedObjectId);
  const selectObject = useSceneStore((state) => state.selectObject);
  const highlightedObjectIds = queryResult?.hits.map((hit) => hit.objectId) ?? [];
  const highlightedIdSet = new Set(highlightedObjectIds);
  const emphasizedIds = new Set([selectedObjectId, ...highlightedObjectIds].filter((value): value is string => Boolean(value)));
  const sortedSceneObjects = sortSceneObjectsForCanvas(SceneMemory.scene.objects);
  const selectedObject = selectedObjectId ? SceneMemory.scene.objects.find((sceneObject) => sceneObject.id === selectedObjectId) : undefined;
  const anchorObject = queryResult?.anchorObjectId
    ? SceneMemory.scene.objects.find((sceneObject) => sceneObject.id === queryResult.anchorObjectId)
    : undefined;
  const anchorSourcePoint = anchorObject ? centerFromGeometry(anchorObject.geometry) : undefined;
  const viewBox = SceneMemory.scene.viewport.viewBox;
  const resolvedViewBox = viewBox
    ? `${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`
    : `0 0 ${SceneMemory.scene.viewport.width} ${SceneMemory.scene.viewport.height}`;

  return (
    <section className="flex h-full min-h-0 flex-col bg-white">
      <div className="border-b border-zinc-200 px-4 py-4 sm:px-6">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <h2 className="text-sm font-semibold text-zinc-950">场景</h2>
          <div className="flex flex-wrap gap-2">
            <span className="rounded-full border border-zinc-200 px-2.5 py-1 text-xs text-zinc-600">{SceneMemory.scene.viewport.width} x {SceneMemory.scene.viewport.height}</span>
            <span className="rounded-full border border-zinc-200 px-2.5 py-1 text-xs text-zinc-600">选择：{selectedObjectId ?? "无"}</span>
            <span className="rounded-full border border-zinc-200 px-2.5 py-1 text-xs text-zinc-600">命中：{highlightedObjectIds.length}</span>
            <span className="rounded-full border border-zinc-200 px-2.5 py-1 text-xs text-zinc-600">模式：{queryResult ? QueryModeLabelMap[queryResult.mode] : "待执行"}</span>
            {queryResult?.anchorPoint ? <span className="rounded-full border border-zinc-200 px-2.5 py-1 text-xs text-zinc-600">锚点：{formatPoint(queryResult.anchorPoint)}</span> : null}
          </div>
        </div>
      </div>
      <div className="min-h-0 flex-1 bg-zinc-50 p-4 sm:p-6">
        <div className="relative h-full overflow-hidden rounded-[24px] border border-zinc-200 bg-[linear-gradient(180deg,#ffffff_0%,#f8fafc_100%)]">
          <div className="absolute left-4 top-4 z-10 rounded-full border border-zinc-200 bg-white/90 px-3 py-1.5 text-[11px] text-zinc-600 backdrop-blur">
            蓝=选中 橙=命中
          </div>
          <svg viewBox={resolvedViewBox} className="h-full w-full min-h-[520px] bg-[radial-gradient(circle_at_top,rgba(255,255,255,0.92),rgba(241,245,249,0.92))]">
            <defs>
              <pattern id="SceneGridPattern" width="40" height="40" patternUnits="userSpaceOnUse">
                <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(15, 23, 42, 0.06)" strokeWidth="1" />
              </pattern>
            </defs>
            <rect
              x={viewBox?.x ?? 0}
              y={viewBox?.y ?? 0}
              width={viewBox?.width ?? SceneMemory.scene.viewport.width}
              height={viewBox?.height ?? SceneMemory.scene.viewport.height}
              fill="url(#SceneGridPattern)"
            />
            {sortedSceneObjects.map((sceneObject) => (
              <SceneObjectVisual
                key={sceneObject.id}
                sceneObject={sceneObject}
                selected={sceneObject.id === selectedObjectId}
                highlighted={highlightedIdSet.has(sceneObject.id)}
                onSelect={selectObject}
              />
            ))}
            {selectedObject ? <SceneObjectBoundsHighlight sceneObject={selectedObject} /> : null}
            {anchorSourcePoint && queryResult?.anchorPoint ? (
              <g>
                <line
                  x1={anchorSourcePoint.x}
                  y1={anchorSourcePoint.y}
                  x2={queryResult.anchorPoint.x}
                  y2={queryResult.anchorPoint.y}
                  stroke="#f97316"
                  strokeWidth="3"
                  strokeDasharray="10 8"
                  opacity="0.92"
                />
                <circle cx={queryResult.anchorPoint.x} cy={queryResult.anchorPoint.y} r="10" fill="#f97316" />
                <circle
                  cx={queryResult.anchorPoint.x}
                  cy={queryResult.anchorPoint.y}
                  r="22"
                  fill="none"
                  stroke="#fdba74"
                  strokeWidth="3"
                  opacity="0.88"
                />
              </g>
            ) : null}
            {sortedSceneObjects.map((sceneObject) => (
              <SceneObjectLabel key={`${sceneObject.id}-label`} sceneObject={sceneObject} emphasized={emphasizedIds.has(sceneObject.id)} />
            ))}
          </svg>
        </div>
      </div>
    </section>
  );
}
