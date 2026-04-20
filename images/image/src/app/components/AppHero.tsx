import { ExportedSceneSvg, SceneRuntimeStats } from "@/app/WorkbenchModel";
import { SceneMemory } from "@/store/SceneStore";
import { formatCount } from "@/app/WorkbenchFormatting";

const statusItems = [
  { label: "文档", value: SceneMemory.scene.sceneId },
  { label: "对象", value: `${formatCount(SceneMemory.scene.objects.length)} 个` },
  { label: "关系", value: `${formatCount(SceneRuntimeStats.relationCount)} 条` },
  { label: "事件", value: `${formatCount(SceneMemory.events.length)} 条` },
  { label: "索引词元", value: formatCount(SceneRuntimeStats.searchableTokenCount) },
  { label: "SVG", value: `${formatCount(ExportedSceneSvg.length)} 字符` }
];

export default function AppHero() {
  return (
    <header className="border-b border-zinc-200 bg-white/95 backdrop-blur">
      <div className="flex flex-col gap-4 px-4 py-4 sm:px-6 xl:flex-row xl:items-center xl:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-zinc-500">
            <span className="rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-1">JSON Scene Middleware</span>
            <span className="rounded-full border border-zinc-200 bg-white px-2.5 py-1">User-Defined Input</span>
          </div>
          <h1 className="mt-3 text-lg font-semibold tracking-tight text-zinc-950 sm:text-xl">统一空间 IR 工作台</h1>
          <p className="mt-1 text-sm text-zinc-500">用户 JSON 输入，经中间层编译后渲染为可查询 SVG。</p>
        </div>
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:min-w-[640px]">
          {statusItems.map((item) => (
            <div key={item.label} className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-3">
              <dt className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">{item.label}</dt>
              <dd className="mt-1 text-sm font-semibold text-zinc-900">{item.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </header>
  );
}
