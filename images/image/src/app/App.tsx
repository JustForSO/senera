import AppHero from "@/app/components/AppHero";
import LeftWorkbenchPanel from "@/app/components/workbench/LeftWorkbenchPanel";
import RightWorkbenchPanel from "@/app/components/workbench/RightWorkbenchPanel";
import SceneCanvasPanel from "@/app/components/SceneCanvasPanel";

export default function App() {
  return (
    <main className="min-h-screen bg-white text-zinc-950">
      <div className="flex h-screen flex-col">
        <AppHero />
        <div className="grid min-h-0 flex-1 grid-cols-1 xl:grid-cols-[300px_minmax(0,1fr)_400px]">
          <div className="min-h-0 border-b border-zinc-200 xl:border-b-0 xl:border-r">
            <LeftWorkbenchPanel />
          </div>
          <div className="min-h-0">
            <SceneCanvasPanel />
          </div>
          <div className="min-h-0 border-t border-zinc-200 xl:border-l xl:border-t-0">
            <RightWorkbenchPanel />
          </div>
        </div>
      </div>
    </main>
  );
}
