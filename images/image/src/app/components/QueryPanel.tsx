import { useDeferredValue, useTransition } from "react";

import { buildQueryExamples } from "@/app/WorkbenchModel";
import { buildObjectEventQuery } from "@/query/SceneQueryExamples";
import { SceneEngine, useSceneStore } from "@/store/SceneStore";

const QueryModeLabelMap = {
  OffsetLookup: "偏移查找",
  ReferenceLookup: "引用定位",
  LabelSearch: "文本搜索",
  EventLookup: "事件查询"
} as const;

const ExpressionLabelMap = {
  FindAtOffset: "偏移查询计划",
  DescribeObject: "引用定位计划",
  SearchObjects: "文本搜索计划",
  ListEvents: "事件查询计划"
} as const;

export default function QueryPanel() {
  const [isPending, startTransition] = useTransition();
  const queryText = useSceneStore((state) => state.queryText);
  const queryResult = useSceneStore((state) => state.queryResult);
  const selectedObjectId = useSceneStore((state) => state.selectedObjectId);
  const setQueryText = useSceneStore((state) => state.setQueryText);
  const runQuery = useSceneStore((state) => state.runQuery);
  const selectObject = useSceneStore((state) => state.selectObject);
  const deferredQueryText = useDeferredValue(queryText);
  const compiledPlan = SceneEngine.compile(deferredQueryText);
  const queryExamples = buildQueryExamples(selectedObjectId);
  const queryPlaceholder = queryExamples[0]?.value ?? "What is 40 units right of Ref#Object?";
  const planPreview = JSON.stringify(compiledPlan.expression, null, 2);
  const isPlanRefreshing = deferredQueryText !== queryText;

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      <div className="border-b border-zinc-200 px-4 py-4 sm:px-5">
        <label className="block" htmlFor="SceneQueryInput">
          <div className="mb-2 flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-zinc-500">查询</span>
            <span className="rounded-full border border-zinc-200 px-2.5 py-1 text-[11px] text-zinc-600">
              {ExpressionLabelMap[compiledPlan.expression.kind]}
            </span>
          </div>
          <textarea
            id="SceneQueryInput"
            className="min-h-[132px] w-full rounded-xl border border-zinc-200 bg-white px-3 py-3 text-sm leading-7 text-zinc-900 outline-none transition focus:border-zinc-400"
            value={queryText}
            onChange={(event) => setQueryText(event.target.value)}
            onKeyDown={(event) => {
              if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
                event.preventDefault();
                startTransition(() => runQuery());
              }
            }}
            placeholder={queryPlaceholder}
          />
        </label>
        <div className="mt-3 flex flex-wrap gap-2">
          {queryExamples.map((example) => (
            <button
              key={`${example.label}:${example.value}`}
              className="rounded-full border border-zinc-200 px-3 py-1.5 text-left text-xs text-zinc-600 transition hover:border-zinc-300 hover:bg-zinc-50 hover:text-zinc-900"
              onClick={() => setQueryText(example.value)}
              type="button"
            >
              {example.label}
            </button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            className="inline-flex min-h-11 items-center justify-center rounded-full bg-zinc-950 px-4 text-sm font-medium text-white transition hover:bg-zinc-800"
            onClick={() => startTransition(() => runQuery())}
            type="button"
          >
            {isPending ? "执行中..." : "执行"}
          </button>
          {selectedObjectId ? (
            <button
              className="inline-flex min-h-11 items-center justify-center rounded-full border border-zinc-200 px-4 text-sm text-zinc-700 transition hover:bg-zinc-50"
              onClick={() => setQueryText(buildObjectEventQuery(selectedObjectId))}
              type="button"
            >
              当前对象事件
            </button>
          ) : null}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto divide-y divide-zinc-200">
        <section className="px-4 py-4 sm:px-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-zinc-950">编译</h3>
            <span className="text-xs text-zinc-500">{isPlanRefreshing ? "刷新中" : "已同步"}</span>
          </div>
          <pre className="overflow-auto rounded-xl bg-zinc-950 p-4 text-[12px] leading-6 text-zinc-100">{planPreview}</pre>
        </section>
        <section className="px-4 py-4 sm:px-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-zinc-950">结果</h3>
            <span className="text-xs text-zinc-500">{queryResult ? QueryModeLabelMap[queryResult.mode] : "未执行"}</span>
          </div>
          <p className="text-sm leading-6 text-zinc-600">{queryResult?.summary ?? "暂无结果"}</p>
          <div className="mt-4 space-y-2">
            {queryResult?.hits.length ? (
              queryResult.hits.map((hit) => (
                <button
                  key={hit.objectId}
                  className="flex w-full items-start justify-between gap-3 rounded-xl border border-zinc-200 px-3 py-3 text-left transition hover:bg-zinc-50"
                  onClick={() => selectObject(hit.objectId)}
                  type="button"
                >
                  <div>
                    <strong className="block text-sm font-semibold text-zinc-900">{hit.objectId}</strong>
                    <span className="mt-1 block text-xs leading-5 text-zinc-500">{hit.reason}</span>
                  </div>
                  <span className="text-xs font-medium text-zinc-500">{hit.score.toFixed(3)}</span>
                </button>
              ))
            ) : (
              <div className="rounded-xl border border-dashed border-zinc-200 px-4 py-6 text-center text-sm text-zinc-500">无命中</div>
            )}
          </div>
          {queryResult?.matchedEvents?.length ? (
            <div className="mt-4 flex flex-wrap gap-2">
              {queryResult.matchedEvents.map((eventRecord) => (
                <span key={eventRecord.id} className="rounded-full border border-zinc-200 px-2.5 py-1 text-[11px] text-zinc-600">
                  {eventRecord.id}
                </span>
              ))}
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}
