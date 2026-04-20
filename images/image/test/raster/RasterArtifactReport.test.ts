import { describe, expect, it } from "vitest";

import {
  buildRasterArtifactFileName,
  buildRasterArtifactFileStem,
  buildSceneRasterArtifactReport,
  serializeSceneRasterArtifactReport
} from "@/raster/RasterArtifactReport";
import { buildDemoSceneMemory } from "@/demo/SceneData";

function createBlankRaster(width: number, height: number) {
  return {
    width,
    height,
    pixels: new Uint8ClampedArray(width * height * 4)
  };
}

describe("RasterArtifactReport", () => {
  it("builds stable artifact file names", () => {
    const fileStem = buildRasterArtifactFileStem("DemoControlPanel", "Ref#Power");

    expect(fileStem).toBe("democontrolpanel-ref-power");
    expect(buildRasterArtifactFileName(fileStem, "mask", "png")).toBe("democontrolpanel-ref-power-mask.png");
  });

  it("builds a structured report from scene artifacts", () => {
    const scene = buildDemoSceneMemory().scene;
    const report = buildSceneRasterArtifactReport(scene, "Ref#Power", {
      sceneImage: createBlankRaster(96, 56),
      maskImage: createBlankRaster(8, 8),
      roiImage: createBlankRaster(16, 16),
      diffImage: createBlankRaster(96, 56),
      diffPixels: 42,
      diffRatio: 42 / (96 * 56),
      maskCoverage: 48,
      objectBounds: {
        x: 14,
        y: 14,
        width: 8,
        height: 8
      }
    });

    expect(report.sceneId).toBe("DemoControlPanel");
    expect(report.objectId).toBe("Ref#Power");
    expect(report.objectLabel).toBe("Power Switch");
    expect(report.objectRole).toBe("Switch");
    expect(report.sceneBounds).toEqual({ x: 140, y: 140, width: 88, height: 88 });
    expect(report.rasterBounds).toEqual({ x: 14, y: 14, width: 8, height: 8 });
    expect(report.maskCoverageRatioOfScene).toBeCloseTo(48 / (96 * 56));
    expect(report.maskDensityWithinBounds).toBeCloseTo(48 / 64);
    expect(report.roiRasterSize).toEqual({ width: 16, height: 16 });

    expect(JSON.parse(serializeSceneRasterArtifactReport(report))).toMatchObject({
      sceneId: "DemoControlPanel",
      objectId: "Ref#Power",
      diffPixels: 42
    });
  });
});

