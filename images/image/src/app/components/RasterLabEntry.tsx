import { Suspense, lazy, type ReactNode, useState } from "react";

const LazyRasterLab = lazy(() => import("@/app/RasterLab"));

function RasterLabShell({ status, footer }: { status: string; footer?: ReactNode }) {
  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      <div className="border-b border-zinc-200 px-4 py-4 sm:px-5">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-zinc-950">栅格</h3>
          <span className="rounded-full border border-zinc-200 px-2.5 py-1 text-[11px] text-zinc-600">{status}</span>
        </div>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center px-6 text-sm text-zinc-500">按需启用</div>
      {footer ? <div className="border-t border-zinc-200 px-4 py-4 sm:px-5">{footer}</div> : null}
    </div>
  );
}

export default function RasterLabEntry() {
  const [isEnabled, setIsEnabled] = useState(false);

  if (!isEnabled) {
    return (
      <RasterLabShell
        status="按需加载"
        footer={
          <button
            className="inline-flex min-h-11 items-center justify-center rounded-full bg-zinc-950 px-4 text-sm font-medium text-white transition hover:bg-zinc-800"
            onClick={() => setIsEnabled(true)}
            type="button"
          >
            打开
          </button>
        }
      />
    );
  }

  return (
    <Suspense fallback={<RasterLabShell status="加载中" />}>
      <LazyRasterLab />
    </Suspense>
  );
}
