import type { SceneRuntimeProfile } from "@/spatial/SpatialIr";

export interface ResolvedSceneRuntimeProfile {
  search: {
    defaultLimit: number;
    exactFieldBoost: number;
    containmentBoost: number;
    specificityWeight: number;
  };
  spatial: {
    cellDensityFactor: number;
    minCellSize: number;
    maxCellSize: number;
    neighborhoodRadius: number;
    offsetDirectHitLimit: number;
    offsetNearestLimit: number;
    defaultOffsetDistance: number;
  };
  events: {
    objectLimit: number;
    sceneLimit: number;
  };
}

export interface SceneQueryCompileOptions {
  defaultSearchLimit: number;
  defaultObjectEventLimit: number;
  defaultSceneEventLimit: number;
  defaultOffsetDistance: number;
}

export const DefaultResolvedSceneRuntimeProfile: ResolvedSceneRuntimeProfile = {
  search: {
    defaultLimit: 5,
    exactFieldBoost: 0.35,
    containmentBoost: 0.2,
    specificityWeight: 1
  },
  spatial: {
    cellDensityFactor: 3,
    minCellSize: 48,
    maxCellSize: 160,
    neighborhoodRadius: 1,
    offsetDirectHitLimit: 5,
    offsetNearestLimit: 3,
    defaultOffsetDistance: 40
  },
  events: {
    objectLimit: 20,
    sceneLimit: 50
  }
};

function clampPositive(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : fallback;
}

function clampNonNegative(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) && value >= 0 ? value : fallback;
}

export function resolveSceneRuntimeProfile(profile: SceneRuntimeProfile | undefined): ResolvedSceneRuntimeProfile {
  const minCellSize = clampPositive(profile?.spatial?.minCellSize, DefaultResolvedSceneRuntimeProfile.spatial.minCellSize);
  const maxCellSize = clampPositive(profile?.spatial?.maxCellSize, DefaultResolvedSceneRuntimeProfile.spatial.maxCellSize);

  return {
    search: {
      defaultLimit: Math.max(1, Math.round(clampPositive(profile?.search?.defaultLimit, DefaultResolvedSceneRuntimeProfile.search.defaultLimit))),
      exactFieldBoost: clampNonNegative(profile?.search?.exactFieldBoost, DefaultResolvedSceneRuntimeProfile.search.exactFieldBoost),
      containmentBoost: clampNonNegative(profile?.search?.containmentBoost, DefaultResolvedSceneRuntimeProfile.search.containmentBoost),
      specificityWeight: clampNonNegative(profile?.search?.specificityWeight, DefaultResolvedSceneRuntimeProfile.search.specificityWeight)
    },
    spatial: {
      cellDensityFactor: clampPositive(profile?.spatial?.cellDensityFactor, DefaultResolvedSceneRuntimeProfile.spatial.cellDensityFactor),
      minCellSize: Math.min(minCellSize, maxCellSize),
      maxCellSize: Math.max(minCellSize, maxCellSize),
      neighborhoodRadius: Math.max(0, Math.round(clampNonNegative(profile?.spatial?.neighborhoodRadius, DefaultResolvedSceneRuntimeProfile.spatial.neighborhoodRadius))),
      offsetDirectHitLimit: Math.max(1, Math.round(clampPositive(profile?.spatial?.offsetDirectHitLimit, DefaultResolvedSceneRuntimeProfile.spatial.offsetDirectHitLimit))),
      offsetNearestLimit: Math.max(1, Math.round(clampPositive(profile?.spatial?.offsetNearestLimit, DefaultResolvedSceneRuntimeProfile.spatial.offsetNearestLimit))),
      defaultOffsetDistance: clampPositive(profile?.spatial?.defaultOffsetDistance, DefaultResolvedSceneRuntimeProfile.spatial.defaultOffsetDistance)
    },
    events: {
      objectLimit: Math.max(1, Math.round(clampPositive(profile?.events?.objectLimit, DefaultResolvedSceneRuntimeProfile.events.objectLimit))),
      sceneLimit: Math.max(1, Math.round(clampPositive(profile?.events?.sceneLimit, DefaultResolvedSceneRuntimeProfile.events.sceneLimit)))
    }
  };
}

export function buildSceneQueryCompileOptions(profile: ResolvedSceneRuntimeProfile): SceneQueryCompileOptions {
  return {
    defaultSearchLimit: profile.search.defaultLimit,
    defaultObjectEventLimit: profile.events.objectLimit,
    defaultSceneEventLimit: profile.events.sceneLimit,
    defaultOffsetDistance: profile.spatial.defaultOffsetDistance
  };
}
