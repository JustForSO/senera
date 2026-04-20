import { describe, expect, it } from "vitest";

import { exportSceneToSvgString } from "@/render/SvgExporter";
import { parseSceneIr } from "@/spatial/SpatialIr";

describe("SvgExporter", () => {
  it("renders extended style attributes and semantic render order", () => {
    const scene = parseSceneIr({
      sceneId: "SvgScene",
      viewport: {
        width: 240,
        height: 160
      },
      objects: [
        {
          id: "Ref#Node",
          label: "Node",
          role: "Module",
          geometry: { kind: "Rect", x: 80, y: 48, width: 64, height: 40 },
          style: {
            fill: "#0f172a",
            stroke: "#e2e8f0",
            strokeWidth: 2,
            strokeDasharray: "6 4",
            strokeLinecap: "round",
            strokeLinejoin: "bevel"
          },
          render: {
            cornerRadius: 12
          }
        },
        {
          id: "Ref#Container",
          label: "Container",
          role: "Module",
          geometry: { kind: "Rect", x: 40, y: 24, width: 160, height: 104 },
          render: {
            zIndex: -10
          },
          behavior: {
            traits: ["container"]
          }
        }
      ],
      relations: []
    });

    const svg = exportSceneToSvgString(scene);

    expect(svg).toContain('rx="12"');
    expect(svg).toContain('stroke-dasharray="6 4"');
    expect(svg).toContain('stroke-linecap="round"');
    expect(svg).toContain('stroke-linejoin="bevel"');
    expect(svg.indexOf('id="Ref#Container"')).toBeLessThan(svg.indexOf('id="Ref#Node"'));
  });
});
