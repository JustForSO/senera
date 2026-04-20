import { bboxFromGeometry } from "@/spatial/GeometryMath";
import type { SceneRasterArtifacts } from "@/raster/RasterArtifacts";
import type { BBox, SceneIr } from "@/spatial/SpatialIr";

export type RasterArtifactKind = "scene" | "mask" | "roi" | "diff" | "report";

export interface SceneRasterArtifactReport {
  schemaVersion: "1.0";
  sceneId: string;
  objectId: string;
  objectLabel?: string;
  objectRole?: string;
  sceneBounds: BBox;
  rasterBounds: BBox;
  sceneViewport: SceneIr["viewport"];
  sceneRasterSize: {
    width: number;
    height: number;
  };
  roiRasterSize: {
    width: number;
    height: number;
  };
  maskCoveragePixels: number;
  maskCoverageRatioOfScene: number;
  maskDensityWithinBounds: number;
  diffPixels: number;
  diffRatio: number;
}

function sanitizeFileSegment(value: string): string {
  const sanitized = value
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();

  return sanitized.length > 0 ? sanitized : "artifact";
}

export function buildRasterArtifactFileStem(sceneId: string, objectId: string): string {
  return `${sanitizeFileSegment(sceneId)}-${sanitizeFileSegment(objectId)}`;
}

export function buildRasterArtifactFileName(
  fileStem: string,
  artifactKind: RasterArtifactKind,
  extension: "png" | "json"
): string {
  return `${fileStem}-${artifactKind}.${extension}`;
}

export function buildSceneRasterArtifactReport(
  scene: SceneIr,
  objectId: string,
  artifacts: SceneRasterArtifacts
): SceneRasterArtifactReport {
  const sceneObject = scene.objects.find((candidate) => candidate.id === objectId);
  if (!sceneObject) {
    throw new Error(`Object ${objectId} was not found in the scene.`);
  }

  const sceneBounds = bboxFromGeometry(sceneObject.geometry);
  const scenePixelCount = Math.max(1, artifacts.sceneImage.width * artifacts.sceneImage.height);
  const rasterBoundsArea = Math.max(1, artifacts.objectBounds.width * artifacts.objectBounds.height);

  return {
    schemaVersion: "1.0",
    sceneId: scene.sceneId,
    objectId,
    ...(sceneObject.label ? { objectLabel: sceneObject.label } : {}),
    ...(sceneObject.role ? { objectRole: sceneObject.role } : {}),
    sceneBounds,
    rasterBounds: artifacts.objectBounds,
    sceneViewport: scene.viewport,
    sceneRasterSize: {
      width: artifacts.sceneImage.width,
      height: artifacts.sceneImage.height
    },
    roiRasterSize: {
      width: artifacts.roiImage.width,
      height: artifacts.roiImage.height
    },
    maskCoveragePixels: artifacts.maskCoverage,
    maskCoverageRatioOfScene: artifacts.maskCoverage / scenePixelCount,
    maskDensityWithinBounds: artifacts.maskCoverage / rasterBoundsArea,
    diffPixels: artifacts.diffPixels,
    diffRatio: artifacts.diffRatio
  };
}

export function serializeSceneRasterArtifactReport(report: SceneRasterArtifactReport): string {
  return JSON.stringify(report, null, 2);
}

