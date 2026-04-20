import { describe, expect, it } from "vitest";

import { binaryMaskFromRaster, compareRasterImages, cropRasterImage } from "@/raster/RasterArtifacts";

describe("RasterArtifacts", () => {
  it("crops a raster image using bounds", () => {
    const raster = {
      width: 4,
      height: 4,
      pixels: new Uint8ClampedArray([
        0, 0, 0, 0, 1, 0, 0, 255, 2, 0, 0, 255, 3, 0, 0, 255,
        4, 0, 0, 255, 5, 0, 0, 255, 6, 0, 0, 255, 7, 0, 0, 255,
        8, 0, 0, 255, 9, 0, 0, 255, 10, 0, 0, 255, 11, 0, 0, 255,
        12, 0, 0, 255, 13, 0, 0, 255, 14, 0, 0, 255, 15, 0, 0, 255
      ])
    };

    const cropped = cropRasterImage(raster, { x: 1, y: 1, width: 2, height: 2 });

    expect(cropped.width).toBe(2);
    expect(cropped.height).toBe(2);
    expect(Array.from(cropped.pixels.slice(0, 8))).toEqual([5, 0, 0, 255, 6, 0, 0, 255]);
  });

  it("builds a binary mask from alpha values", () => {
    const mask = binaryMaskFromRaster({
      width: 2,
      height: 1,
      pixels: new Uint8ClampedArray([10, 10, 10, 0, 20, 20, 20, 255])
    });

    expect(mask.coverage).toBe(1);
    expect(Array.from(mask.image.pixels)).toEqual([0, 0, 0, 0, 255, 255, 255, 255]);
  });

  it("computes a diff mask between same-sized rasters", () => {
    const first = {
      width: 1,
      height: 1,
      pixels: new Uint8ClampedArray([0, 0, 0, 255])
    };
    const second = {
      width: 1,
      height: 1,
      pixels: new Uint8ClampedArray([255, 255, 255, 255])
    };

    const diff = compareRasterImages(first, second);

    expect(diff.diffPixels).toBe(1);
    expect(diff.diffRatio).toBe(1);
    expect(diff.image.pixels[3]).toBeGreaterThan(0);
  });
});

