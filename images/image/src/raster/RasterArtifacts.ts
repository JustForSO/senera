import pixelmatch from "pixelmatch";
import { initWasm, Resvg } from "@resvg/resvg-wasm";
import wasmUrl from "@resvg/resvg-wasm/index_bg.wasm?url";

import { bboxFromGeometry } from "@/spatial/GeometryMath";
import type { BBox, SceneIr, SceneObject } from "@/spatial/SpatialIr";
import { exportSceneToSvgString } from "@/render/SvgExporter";

export interface RasterImage {
  width: number;
  height: number;
  pixels: Uint8ClampedArray;
  pngBytes?: Uint8Array;
}

export interface RasterDiffResult {
  image: RasterImage;
  diffPixels: number;
  diffRatio: number;
}

export interface SceneRasterArtifacts {
  sceneImage: RasterImage;
  maskImage: RasterImage;
  roiImage: RasterImage;
  diffImage: RasterImage;
  diffPixels: number;
  diffRatio: number;
  maskCoverage: number;
  objectBounds: BBox;
}

let wasmInitPromise: Promise<void> | undefined;

function ensureRasterWasmReady(): Promise<void> {
  if (!wasmInitPromise) {
    wasmInitPromise = initWasm(fetch(wasmUrl));
  }

  return wasmInitPromise;
}

function createBlankRaster(width: number, height: number): RasterImage {
  return {
    width,
    height,
    pixels: new Uint8ClampedArray(width * height * 4)
  };
}

function cloneSceneObject(sceneObject: SceneObject, styleOverride?: SceneObject["style"]): SceneObject {
  return {
    ...sceneObject,
    style: {
      ...sceneObject.style,
      ...styleOverride
    }
  };
}

function getSceneViewBox(scene: SceneIr): BBox {
  return scene.viewport.viewBox ?? {
    x: 0,
    y: 0,
    width: scene.viewport.width,
    height: scene.viewport.height
  };
}

function sceneBoundsToRasterBounds(scene: SceneIr, raster: RasterImage, bounds: BBox): BBox {
  const viewBox = getSceneViewBox(scene);
  const scaleX = raster.width / viewBox.width;
  const scaleY = raster.height / viewBox.height;

  return {
    x: (bounds.x - viewBox.x) * scaleX,
    y: (bounds.y - viewBox.y) * scaleY,
    width: bounds.width * scaleX,
    height: bounds.height * scaleY
  };
}

function objectScene(scene: SceneIr, objectId: string, objectTransform?: (sceneObject: SceneObject) => SceneObject): SceneIr {
  const selectedObject = scene.objects.find((sceneObject) => sceneObject.id === objectId);
  if (!selectedObject) {
    throw new Error(`Object ${objectId} was not found in the scene.`);
  }

  return {
    ...scene,
    objects: [objectTransform ? objectTransform(selectedObject) : selectedObject],
    relations: scene.relations.filter((relation) => relation.subjectId === objectId || relation.objectId === objectId)
  };
}

function sceneWithoutObject(scene: SceneIr, objectId: string): SceneIr {
  return {
    ...scene,
    objects: scene.objects.filter((sceneObject) => sceneObject.id !== objectId),
    relations: scene.relations.filter((relation) => relation.subjectId !== objectId && relation.objectId !== objectId)
  };
}

export function cropRasterImage(raster: RasterImage, bounds: BBox, padding = 0): RasterImage {
  const startX = Math.max(0, Math.floor(bounds.x - padding));
  const startY = Math.max(0, Math.floor(bounds.y - padding));
  const endX = Math.min(raster.width, Math.ceil(bounds.x + bounds.width + padding));
  const endY = Math.min(raster.height, Math.ceil(bounds.y + bounds.height + padding));
  const width = Math.max(1, endX - startX);
  const height = Math.max(1, endY - startY);
  const result = createBlankRaster(width, height);

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const sourceIndex = ((startY + y) * raster.width + (startX + x)) * 4;
      const targetIndex = (y * width + x) * 4;
      result.pixels[targetIndex] = raster.pixels[sourceIndex]!;
      result.pixels[targetIndex + 1] = raster.pixels[sourceIndex + 1]!;
      result.pixels[targetIndex + 2] = raster.pixels[sourceIndex + 2]!;
      result.pixels[targetIndex + 3] = raster.pixels[sourceIndex + 3]!;
    }
  }

  return result;
}

export function binaryMaskFromRaster(raster: RasterImage, alphaThreshold = 1): { image: RasterImage; coverage: number } {
  const result = createBlankRaster(raster.width, raster.height);
  let coverage = 0;

  for (let index = 0; index < raster.pixels.length; index += 4) {
    const isOpaque = (raster.pixels[index + 3] ?? 0) >= alphaThreshold;
    result.pixels[index] = isOpaque ? 255 : 0;
    result.pixels[index + 1] = isOpaque ? 255 : 0;
    result.pixels[index + 2] = isOpaque ? 255 : 0;
    result.pixels[index + 3] = isOpaque ? 255 : 0;

    if (isOpaque) {
      coverage += 1;
    }
  }

  return { image: result, coverage };
}

export function compareRasterImages(first: RasterImage, second: RasterImage): RasterDiffResult {
  if (first.width !== second.width || first.height !== second.height) {
    throw new Error("Raster diff requires images with the same dimensions.");
  }

  const output = new Uint8ClampedArray(first.width * first.height * 4);
  const diffPixels = pixelmatch(first.pixels, second.pixels, output, first.width, first.height, {
    alpha: 0.2,
    diffMask: true,
    threshold: 0.08
  });

  return {
    image: {
      width: first.width,
      height: first.height,
      pixels: output
    },
    diffPixels,
    diffRatio: diffPixels / (first.width * first.height)
  };
}

export async function rasterizeSvgToImage(svgText: string): Promise<RasterImage> {
  await ensureRasterWasmReady();

  const resvg = new Resvg(svgText, {
    background: "rgba(0,0,0,0)"
  });
  const rendered = resvg.render();
  const image: RasterImage = {
    width: rendered.width,
    height: rendered.height,
    pixels: new Uint8ClampedArray(rendered.pixels),
    pngBytes: new Uint8Array(rendered.asPng())
  };

  rendered.free();
  resvg.free();

  return image;
}

export async function rasterizeScene(scene: SceneIr): Promise<RasterImage> {
  return rasterizeSvgToImage(exportSceneToSvgString(scene));
}

export async function rasterizeSceneArtifacts(scene: SceneIr, objectId: string): Promise<SceneRasterArtifacts> {
  const selectedObject = scene.objects.find((sceneObject) => sceneObject.id === objectId);
  if (!selectedObject) {
    throw new Error(`Object ${objectId} was not found in the scene.`);
  }

  const sceneImage = await rasterizeScene(scene);
  const isolatedObjectImage = await rasterizeScene(
    objectScene(scene, objectId, (sceneObject) =>
      cloneSceneObject(sceneObject, {
        fill: "#ffffff",
        stroke: "#ffffff",
        strokeWidth: Math.max(sceneObject.style?.strokeWidth ?? 1, 2),
        opacity: 1
      })
    )
  );
  const maskResult = binaryMaskFromRaster(isolatedObjectImage);
  const objectBounds = sceneBoundsToRasterBounds(scene, sceneImage, bboxFromGeometry(selectedObject.geometry));
  const roiImage = cropRasterImage(sceneImage, objectBounds, 24);
  const diffResult = compareRasterImages(sceneImage, await rasterizeScene(sceneWithoutObject(scene, objectId)));

  return {
    sceneImage,
    maskImage: maskResult.image,
    roiImage,
    diffImage: diffResult.image,
    diffPixels: diffResult.diffPixels,
    diffRatio: diffResult.diffRatio,
    maskCoverage: maskResult.coverage,
    objectBounds
  };
}

export async function rasterImageToObjectUrl(raster: RasterImage): Promise<string> {
  const canvas = document.createElement("canvas");
  canvas.width = raster.width;
  canvas.height = raster.height;
  const context = canvas.getContext("2d");

  if (!context) {
    throw new Error("Canvas 2D context is unavailable.");
  }

  const imageData = new ImageData(new Uint8ClampedArray(raster.pixels), raster.width, raster.height);
  context.putImageData(imageData, 0, 0);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((value) => {
      if (value) {
        resolve(value);
        return;
      }

      reject(new Error("Raster image export failed."));
    }, "image/png");
  });

  return URL.createObjectURL(blob);
}

export function pngBytesToObjectUrl(pngBytes: Uint8Array): string {
  return URL.createObjectURL(new Blob([new Uint8Array(pngBytes)], { type: "image/png" }));
}

