import { buildRasterArtifactFileName } from "@/raster/RasterArtifactReport";
import { formatBounds, formatPercent } from "@/app/WorkbenchFormatting";
import RasterPreviewCard from "@/app/components/raster/RasterPreviewCard";
import { useRasterPreview } from "@/app/hooks/useRasterPreview";

export default function RasterLab() {
  const state = useRasterPreview();

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      <div className="border-b border-zinc-200 px-4 py-4 sm:px-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-zinc-950">像素级辅助检查</h3>
            <p className="mt-1 text-xs leading-5 text-zinc-500">当前对象的掩码、ROI、差分图和导出报告都在这里查看。</p>
          </div>
          <span className="rounded-full border border-zinc-200 px-2.5 py-1 text-[11px] text-zinc-600">{state.objectId ?? "未选对象"}</span>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-4 py-4 sm:px-5">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <div className="rounded-xl border border-zinc-200 px-3 py-3">
            <strong className="block text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">状态</strong>
            <p className="mt-2 text-sm text-zinc-900">{state.status}</p>
          </div>
          <div className="rounded-xl border border-zinc-200 px-3 py-3">
            <strong className="block text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">掩码像素</strong>
            <p className="mt-2 text-sm text-zinc-900">{state.artifacts ? `${state.artifacts.maskCoverage} px` : "-"}</p>
          </div>
          <div className="rounded-xl border border-zinc-200 px-3 py-3">
            <strong className="block text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">掩码密度</strong>
            <p className="mt-2 text-sm text-zinc-900">{state.report ? formatPercent(state.report.maskDensityWithinBounds) : "-"}</p>
          </div>
          <div className="rounded-xl border border-zinc-200 px-3 py-3">
            <strong className="block text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">差分像素</strong>
            <p className="mt-2 text-sm text-zinc-900">{state.artifacts ? `${state.artifacts.diffPixels}` : "-"}</p>
          </div>
          <div className="rounded-xl border border-zinc-200 px-3 py-3">
            <strong className="block text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">差分比例</strong>
            <p className="mt-2 text-sm text-zinc-900">{state.artifacts ? formatPercent(state.artifacts.diffRatio) : "-"}</p>
          </div>
          <div className="rounded-xl border border-zinc-200 px-3 py-3">
            <strong className="block text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">场景边界</strong>
            <p className="mt-2 text-sm text-zinc-900">{state.report ? formatBounds(state.report.sceneBounds) : "-"}</p>
          </div>
        </div>
        {state.status === "ready" && state.downloadStem ? (
          <div className="mt-4 flex flex-wrap gap-2">
            <a className="rounded-full border border-zinc-200 px-3 py-2 text-sm text-zinc-700 transition hover:bg-zinc-50" href={state.sceneUrl} download={buildRasterArtifactFileName(state.downloadStem, "scene", "png")}>
              下载场景 PNG
            </a>
            <a className="rounded-full border border-zinc-200 px-3 py-2 text-sm text-zinc-700 transition hover:bg-zinc-50" href={state.maskUrl} download={buildRasterArtifactFileName(state.downloadStem, "mask", "png")}>
              下载掩码 PNG
            </a>
            <a className="rounded-full border border-zinc-200 px-3 py-2 text-sm text-zinc-700 transition hover:bg-zinc-50" href={state.roiUrl} download={buildRasterArtifactFileName(state.downloadStem, "roi", "png")}>
              下载 ROI PNG
            </a>
            <a className="rounded-full border border-zinc-200 px-3 py-2 text-sm text-zinc-700 transition hover:bg-zinc-50" href={state.diffUrl} download={buildRasterArtifactFileName(state.downloadStem, "diff", "png")}>
              下载差分 PNG
            </a>
            <a className="rounded-full border border-zinc-200 px-3 py-2 text-sm text-zinc-700 transition hover:bg-zinc-50" href={state.reportUrl} download={buildRasterArtifactFileName(state.downloadStem, "report", "json")}>
              下载报告 JSON
            </a>
          </div>
        ) : null}
        {state.status === "error" ? <p className="mt-4 text-sm text-rose-600">{state.error}</p> : null}
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <RasterPreviewCard title="场景 PNG" subtitle="整张场景的光栅化结果" imageUrl={state.sceneUrl} />
          <RasterPreviewCard title="对象掩码" subtitle="对象的二值 Alpha 掩码" imageUrl={state.maskUrl} />
          <RasterPreviewCard title="对象 ROI" subtitle="对象附近的裁切区域" imageUrl={state.roiUrl} />
          <RasterPreviewCard title="差分图" subtitle="从场景里移除对象后的差分结果" imageUrl={state.diffUrl} />
        </div>
      </div>
    </div>
  );
}
