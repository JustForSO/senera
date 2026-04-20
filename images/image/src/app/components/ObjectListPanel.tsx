import { useDeferredValue, useState } from "react";

import { EventCountByObjectId, OrderedSceneObjects } from "@/app/WorkbenchModel";
import { normalizeSceneSearchText } from "@/runtime/SceneSearchText";
import { collectObjectSearchTexts } from "@/spatial/ObjectSemantics";
import { useSceneStore } from "@/store/SceneStore";

function matchesObject(searchText: string, values: Array<string | undefined>) {
  if (!searchText) {
    return true;
  }

  const normalizedSearchText = normalizeSceneSearchText(searchText);
  return values.some((value) => value && normalizeSceneSearchText(value).includes(normalizedSearchText));
}

export default function ObjectListPanel() {
  const [searchText, setSearchText] = useState("");
  const deferredSearchText = useDeferredValue(searchText.trim());
  const selectedObjectId = useSceneStore((state) => state.selectedObjectId);
  const selectObject = useSceneStore((state) => state.selectObject);
  const filteredObjects = OrderedSceneObjects.filter((sceneObject) =>
    matchesObject(deferredSearchText, collectObjectSearchTexts(sceneObject, { includeGeometryKind: true }))
  );

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      <div className="border-b border-zinc-200 px-4 py-4 sm:px-5">
        <label className="block" htmlFor="ObjectSearchInput">
          <span className="mb-2 block text-xs font-medium text-zinc-500">搜索对象</span>
          <input
            id="ObjectSearchInput"
            className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none transition focus:border-zinc-400"
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            placeholder="按名称、Ref、角色或几何类型搜索"
            type="text"
          />
        </label>
      </div>
      <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 text-xs text-zinc-500 sm:px-5">
        <span>匹配结果</span>
        <span>
          {filteredObjects.length} / {OrderedSceneObjects.length}
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        {filteredObjects.length > 0 ? (
          <div className="divide-y divide-zinc-200">
            {filteredObjects.map((sceneObject) => {
              const eventCount = EventCountByObjectId.get(sceneObject.id) ?? 0;
              const active = sceneObject.id === selectedObjectId;
              return (
                <button
                  key={sceneObject.id}
                  aria-pressed={active}
                  className={`flex w-full flex-col gap-2 px-4 py-4 text-left transition sm:px-5 ${active ? "bg-zinc-950 text-white" : "bg-white text-zinc-900 hover:bg-zinc-50"}`}
                  onClick={() => selectObject(sceneObject.id)}
                  type="button"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <strong className="block text-sm font-semibold">{sceneObject.label ?? sceneObject.id}</strong>
                      <span className={`mt-1 block text-xs ${active ? "text-zinc-300" : "text-zinc-500"}`}>{sceneObject.id}</span>
                    </div>
                    {sceneObject.role ? (
                      <span className={`rounded-full border px-2.5 py-1 text-[11px] ${active ? "border-zinc-700 text-zinc-200" : "border-zinc-200 text-zinc-600"}`}>
                        {sceneObject.role}
                      </span>
                    ) : null}
                  </div>
                  <div className={`flex flex-wrap gap-2 text-xs ${active ? "text-zinc-300" : "text-zinc-500"}`}>
                    <span>{sceneObject.geometry.kind}</span>
                    <span>{eventCount} 条事件</span>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex h-full min-h-[220px] items-center justify-center px-6 text-center">
            <div className="space-y-2">
              <strong className="block text-sm font-semibold text-zinc-900">没有匹配对象</strong>
              <p className="text-sm leading-6 text-zinc-500">可以尝试输入对象名称、Ref、角色或几何类型。</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
