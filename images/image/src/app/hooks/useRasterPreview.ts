import { useEffect, useState } from "react";

import {
  buildRasterArtifactFileStem,
  buildSceneRasterArtifactReport,
  serializeSceneRasterArtifactReport,
  type SceneRasterArtifactReport
} from "@/raster/RasterArtifactReport";
import {
  pngBytesToObjectUrl,
  rasterImageToObjectUrl,
  rasterizeSceneArtifacts,
  type SceneRasterArtifacts
} from "@/raster/RasterArtifacts";
import { getDefaultFocusObjectId } from "@/app/WorkbenchModel";
import { SceneMemory, useSceneStore } from "@/store/SceneStore";

export interface RasterPreviewState {
  status: "idle" | "loading" | "ready" | "error";
  objectId: string | undefined;
  sceneUrl: string | undefined;
  maskUrl: string | undefined;
  roiUrl: string | undefined;
  diffUrl: string | undefined;
  reportUrl: string | undefined;
  downloadStem: string | undefined;
  artifacts: SceneRasterArtifacts | undefined;
  report: SceneRasterArtifactReport | undefined;
  error: string | undefined;
}

const IdleRasterPreviewState: RasterPreviewState = {
  status: "idle",
  objectId: undefined,
  sceneUrl: undefined,
  maskUrl: undefined,
  roiUrl: undefined,
  diffUrl: undefined,
  reportUrl: undefined,
  downloadStem: undefined,
  artifacts: undefined,
  report: undefined,
  error: undefined
};

export function useRasterPreview(): RasterPreviewState {
  const selectedObjectId = useSceneStore((state) => state.selectedObjectId);
  const activeObjectId = selectedObjectId ?? getDefaultFocusObjectId(SceneMemory);
  const [state, setState] = useState<RasterPreviewState>(IdleRasterPreviewState);

  useEffect(() => {
    if (!activeObjectId) {
      setState(IdleRasterPreviewState);
      return undefined;
    }

    const objectId = activeObjectId;
    let closed = false;
    const objectUrls: string[] = [];
    const trackUrl = (url: string) => {
      objectUrls.push(url);
      return url;
    };

    async function loadArtifacts() {
      setState({
        ...IdleRasterPreviewState,
        status: "loading",
        objectId
      });

      try {
        const artifacts = await rasterizeSceneArtifacts(SceneMemory.scene, objectId);
        const report = buildSceneRasterArtifactReport(SceneMemory.scene, objectId, artifacts);
        const sceneUrl = trackUrl(
          artifacts.sceneImage.pngBytes
            ? pngBytesToObjectUrl(artifacts.sceneImage.pngBytes)
            : await rasterImageToObjectUrl(artifacts.sceneImage)
        );
        const maskUrl = trackUrl(await rasterImageToObjectUrl(artifacts.maskImage));
        const roiUrl = trackUrl(await rasterImageToObjectUrl(artifacts.roiImage));
        const diffUrl = trackUrl(await rasterImageToObjectUrl(artifacts.diffImage));
        const reportUrl = trackUrl(
          URL.createObjectURL(
            new Blob([serializeSceneRasterArtifactReport(report)], {
              type: "application/json"
            })
          )
        );

        if (closed) {
          objectUrls.forEach((url) => URL.revokeObjectURL(url));
          return;
        }

        setState({
          status: "ready",
          objectId,
          sceneUrl,
          maskUrl,
          roiUrl,
          diffUrl,
          reportUrl,
          downloadStem: buildRasterArtifactFileStem(SceneMemory.scene.sceneId, objectId),
          artifacts,
          report,
          error: undefined
        });
      } catch (error) {
        objectUrls.forEach((url) => URL.revokeObjectURL(url));

        if (closed) {
          return;
        }

        setState({
          ...IdleRasterPreviewState,
          status: "error",
          objectId,
          error: error instanceof Error ? error.message : String(error)
        });
      }
    }

    void loadArtifacts();

    return () => {
      closed = true;
      objectUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [activeObjectId]);

  return state;
}
