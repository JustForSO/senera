import { formatIsoClock, formatIsoDate } from "@/app/WorkbenchFormatting";
import { SceneIndex, useSceneStore } from "@/store/SceneStore";

export default function EventTimelinePanel() {
  const selectedObjectId = useSceneStore((state) => state.selectedObjectId);
  const selectObject = useSceneStore((state) => state.selectObject);
  const relevantEvents = selectedObjectId ? SceneIndex.getEventsForObject(selectedObjectId) : SceneIndex.events;

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      <div className="border-b border-zinc-200 px-4 py-4 sm:px-5">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-zinc-950">事件</h3>
          <span className="rounded-full border border-zinc-200 px-2.5 py-1 text-[11px] text-zinc-600">{selectedObjectId ?? "全场景"}</span>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-4 py-2 sm:px-5">
        {relevantEvents.length > 0 ? (
          <ol className="relative">
            {relevantEvents.map((eventRecord) => {
              const targetIds = [...new Set([...(eventRecord.targetId ? [eventRecord.targetId] : []), ...eventRecord.targetIds])];
              return (
                <li key={eventRecord.id} className="relative border-l border-zinc-200 pl-4 last:pb-0">
                  <div className="absolute -left-[5px] top-5 h-2.5 w-2.5 rounded-full bg-zinc-900" />
                  <div className="py-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <strong className="block text-sm font-semibold text-zinc-900">{eventRecord.title ?? eventRecord.id}</strong>
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
                          <span className="rounded-full border border-zinc-200 px-2.5 py-1">{eventRecord.type}</span>
                          <span>{formatIsoDate(eventRecord.time)}</span>
                          <span>{formatIsoClock(eventRecord.time)}</span>
                          {targetIds.map((targetId) => (
                            <button
                              key={targetId}
                              className="rounded-full border border-zinc-200 px-2.5 py-1 transition hover:bg-zinc-50"
                              onClick={() => selectObject(targetId)}
                              type="button"
                            >
                              {targetId}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                    <p className="mt-3 text-sm leading-6 text-zinc-600">{eventRecord.summary}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        ) : (
          <div className="flex h-full min-h-[220px] items-center justify-center text-sm text-zinc-500">暂无事件</div>
        )}
      </div>
    </div>
  );
}
