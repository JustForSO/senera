import { useState } from "react";

import EventTimelinePanel from "@/app/components/EventTimelinePanel";
import QueryPanel from "@/app/components/QueryPanel";
import RasterLabEntry from "@/app/components/RasterLabEntry";

const tabs = [
  { id: "query", label: "查询" },
  { id: "events", label: "事件" },
  { id: "raster", label: "栅格" }
] as const;

type RightTabId = (typeof tabs)[number]["id"];

function tabClassName(active: boolean): string {
  return active
    ? "rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white"
    : "rounded-lg px-3 py-1.5 text-sm font-medium text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900";
}

export default function RightWorkbenchPanel() {
  const [activeTab, setActiveTab] = useState<RightTabId>("query");

  return (
    <aside className="flex h-full min-h-0 flex-col bg-white">
      <div className="border-b border-zinc-200 px-4 py-4 sm:px-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-zinc-950">控制台</h2>
          <span className="rounded-full border border-zinc-200 px-2.5 py-1 text-xs text-zinc-600">{tabs.find((tab) => tab.id === activeTab)?.label}</span>
        </div>
      </div>
      <div className="border-b border-zinc-200 px-3 py-2">
        <div className="inline-flex rounded-xl border border-zinc-200 bg-zinc-50 p-1">
          {tabs.map((tab) => (
            <button key={tab.id} className={tabClassName(tab.id === activeTab)} onClick={() => setActiveTab(tab.id)} type="button">
              {tab.label}
            </button>
          ))}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden">
        {activeTab === "query" ? <QueryPanel /> : activeTab === "events" ? <EventTimelinePanel /> : <RasterLabEntry />}
      </div>
    </aside>
  );
}
