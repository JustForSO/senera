import { centerFromGeometry } from "@/spatial/GeometryMath";
import { ExportedSceneSvg } from "@/app/WorkbenchModel";
import { SceneMemory, useSceneStore } from "@/store/SceneStore";
import { formatBounds, formatCount, formatPoint } from "@/app/WorkbenchFormatting";

const QueryModeLabelMap = {
  OffsetLookup: "偏移查找",
  ReferenceLookup: "引用定位",
  LabelSearch: "文本搜索",
  EventLookup: "事件查询"
} as const;

export default function SceneSummaryBand() {
  const selectedObjectId = useSceneStore((state) => state.selectedObjectId);
  const queryResult = useSceneStore((state) => state.queryResult);
  const selectedObject = selectedObjectId ? SceneMemory.scene.objects.find((sceneObject) => sceneObject.id === selectedObjectId) : undefined;
  const selectedCenter = selectedObject ? centerFromGeometry(selectedObject.geometry) : undefined;
  const summaryItems = [
    {
      label: "场景 ID",
      value: SceneMemory.scene.sceneId,
      detail: "当前结构化场景根节点"
    },
    {
      label: "视口",
      value: `${SceneMemory.scene.viewport.width} × ${SceneMemory.scene.viewport.height}`,
      detail: SceneMemory.scene.viewport.viewBox ? formatBounds(SceneMemory.scene.viewport.viewBox) : "使用自然视口尺寸"
    },
    {
      label: "对象",
      value: `${formatCount(SceneMemory.scene.objects.length)} 个`,
      detail: `${formatCount(SceneMemory.scene.relations.length)} 条关系记录`
    },
    {
      label: "事件",
      value: `${formatCount(SceneMemory.events.length)} 条`,
      detail: "事件统一绑定到对象引用"
    },
    {
      label: "SVG 导出",
      value: `${formatCount(ExportedSceneSvg.length)} 字符`,
      detail: "可逆、可复现、可再次渲染"
    },
    {
      label: "当前状态",
      value: queryResult ? QueryModeLabelMap[queryResult.mode] : "待执行",
      detail: selectedCenter ? `当前对象中心点 ${formatPoint(selectedCenter)}` : "尚未固定对象"
    }
  ];

  return (
    <section className="SummaryBand">
      {summaryItems.map((item) => (
        <article key={item.label} className="SummaryCard Surface">
          <span>{item.label}</span>
          <strong>{item.value}</strong>
          <p>{item.detail}</p>
        </article>
      ))}
    </section>
  );
}
