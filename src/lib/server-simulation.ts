import { CampusPreset, GenRankRegionDataset, GhostSimulationResult } from "@/lib/types";
import { getRegionGymDataset } from "@/lib/genrank";
import { computeWalkRouteMetrics } from "@/lib/geo-engine";
import { calculateGhostSimulation } from "@/lib/ghost-calculator";

export async function runInitialCampusSimulation(campus: CampusPreset): Promise<{
  dataset: GenRankRegionDataset;
  results: GhostSimulationResult[];
}> {
  const dataset = await getRegionGymDataset(campus.regionKey);
  const input = {
    origin: campus.campusCenter,
    originLabel: campus.shortName,
    stationCoord: campus.stationCoord,
    stationLabel: campus.subwayStation,
    monthlyFee: 65000,
    months: 6,
    weeklyGoal: 4,
    prefersEvening: true,
    rainSensitive: true,
  };

  const results = await Promise.all(
    dataset.gyms.map(async (gym) => {
      const route = await computeWalkRouteMetrics(
        input.origin,
        gym.coord,
        input.stationCoord,
        campus.baseElevationM
      );
      return calculateGhostSimulation(gym, route, input);
    })
  );

  return { dataset, results };
}
