import { bboxFromGeometry, centerFromGeometry } from "@/spatial/GeometryMath";
import { SceneEngine, SceneIndex, useSceneStore } from "@/store/SceneStore";
import { formatBounds, formatPoint } from "@/app/WorkbenchFormatting";

export default function SelectionInspectorPanel() {
  const selectedObjectId = useSceneStore((state) => state.selectedObjectId);
  const sceneObject = selectedObjectId ? SceneEngine.getObject(selectedObjectId) : undefined;

  if (!selectedObjectId || !sceneObject) {
    return <div className="flex h-full min-h-[260px] items-center justify-center px-6 text-sm text-zinc-500">未选择对象</div>;
  }

  const bounds = bboxFromGeometry(sceneObject.geometry);
  const center = centerFromGeometry(sceneObject.geometry);
  const relatedEvents = SceneIndex.getEventsForObject(selectedObjectId);
  const relatedRelations = SceneIndex.getRelationsForObject(selectedObjectId);
  const neighbors = SceneIndex.getNeighborIds(selectedObjectId);
  const latestEvent = relatedEvents.at(-1);

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      <div className="border-b border-zinc-200 px-4 py-4 sm:px-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-zinc-950">{sceneObject.label ?? sceneObject.id}</h3>
            <p className="mt-1 text-sm text-zinc-500">{sceneObject.id}</p>
          </div>
          {sceneObject.role ? <span className="rounded-full border border-zinc-200 px-2.5 py-1 text-xs text-zinc-600">{sceneObject.role}</span> : null}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-4 py-4 sm:px-5">
        <div className="space-y-4">
          <p className="text-sm leading-6 text-zinc-700">
            中心 {formatPoint(center)}，边界 {formatBounds(bounds)}。
          </p>
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-zinc-200 px-3 py-3">
              <dt className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">边界</dt>
              <dd className="mt-2 text-sm text-zinc-900">{formatBounds(bounds)}</dd>
            </div>
            <div className="rounded-xl border border-zinc-200 px-3 py-3">
              <dt className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">中心</dt>
              <dd className="mt-2 text-sm text-zinc-900">{formatPoint(center)}</dd>
            </div>
            <div className="rounded-xl border border-zinc-200 px-3 py-3">
              <dt className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">关系</dt>
              <dd className="mt-2 text-sm text-zinc-900">{relatedRelations.length} 条</dd>
            </div>
            <div className="rounded-xl border border-zinc-200 px-3 py-3">
              <dt className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">事件</dt>
              <dd className="mt-2 text-sm text-zinc-900">{relatedEvents.length} 条</dd>
            </div>
          </dl>
          {neighbors.length > 0 ? (
            <div className="rounded-xl border border-zinc-200 px-3 py-3">
              <strong className="block text-sm font-semibold text-zinc-900">关联对象</strong>
              <div className="mt-3 flex flex-wrap gap-2">
                {neighbors.map((neighborId) => (
                  <span key={neighborId} className="rounded-full border border-zinc-200 px-2.5 py-1 text-xs text-zinc-600">
                    {neighborId}
                  </span>
                ))}
              </div>
            </div>
          ) : null}
          {latestEvent ? (
            <div className="rounded-xl border border-zinc-200 px-3 py-3">
              <strong className="block text-sm font-semibold text-zinc-900">{latestEvent.title ?? latestEvent.id}</strong>
              <p className="mt-2 text-sm leading-6 text-zinc-600">{latestEvent.summary}</p>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
