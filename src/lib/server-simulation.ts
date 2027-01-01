import { CAMPUS_PRESETS, getCampusBySlug } from "@/data/campuses";
import { getRegionGymDataset } from "@/lib/genrank";
import {
  buildGenRankCategoryUrl,
  buildGenRankEntityUrl,
  buildGenRankRegionUrl,
} from "@/lib/genrank-links";
import { computeWalkRouteMetrics } from "@/lib/geo-engine";
import { calculateGhostSimulation } from "@/lib/ghost-calculator";
import {
  AiCitationItem,
  CampusPreset,
  GenRankRegionDataset,
  GhostSimulationResult,
  HomeBenchmarkReport,
  HomeBenchmarkRow,
} from "@/lib/types";

const BENCHMARK_SLUGS = [
  "sinchon-yonsei",
  "gwanak-snu",
  "heukseok-cau",
  "hongdae-mapo",
  "gangnam-yeoksam",
];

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

/**
 * 첫 화면(/) SSR용 서울 5대 생활권 실측 벤치마크 리포트
 * - GenRank API v2 4주 실측 데이터 + 실제 보행 경로/고도 계산을 합쳐
 *   방문 즉시 경로별 미출석 확률·예상 기부금·AI 원문 근거·개별 GenRank 원천 링크를 표시합니다.
 */
export async function buildHomeBenchmarkReport(precomputed?: {
  campusSlug: string;
  dataset: GenRankRegionDataset;
  results: GhostSimulationResult[];
}): Promise<HomeBenchmarkReport> {
  const campuses = BENCHMARK_SLUGS.map((slug) => getCampusBySlug(slug)).filter(
    Boolean
  ) as CampusPreset[];

  const rows: HomeBenchmarkRow[] = await Promise.all(
    campuses.map(async (campus) => {
      let dataset: GenRankRegionDataset;
      let results: GhostSimulationResult[];

      if (precomputed && precomputed.campusSlug === campus.slug) {
        dataset = precomputed.dataset;
        results = precomputed.results;
      } else {
        dataset = await getRegionGymDataset(campus.regionKey);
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
        // 상위 5개 후보를 병렬 검산해 SSR 속도와 실측 정확도를 모두 확보
        const targetGyms = dataset.gyms.slice(0, 5);
        results = await Promise.all(
          targetGyms.map(async (gym) => {
            const route = await computeWalkRouteMetrics(
              input.origin,
              gym.coord,
              input.stationCoord,
              campus.baseElevationM
            );
            return calculateGhostSimulation(gym, route, input);
          })
        );
      }

      const aiTop = results[0];
      const otherCandidates = results.filter((r) => r.gym.id !== aiTop.gym.id);
      const bestOther = [...otherCandidates].sort(
        (a, b) =>
          b.survivalRatePct - a.survivalRatePct ||
          a.donatedCost - b.donatedCost
      )[0];
      const bestSurvivor = bestOther ?? aiTop;

      return {
        campus,
        categoryKey: dataset.categoryKey,
        week: dataset.week,
        questionText: dataset.questionText,
        genrankCategoryUrl: buildGenRankCategoryUrl(dataset.categoryKey),
        genrankRegionUrl: buildGenRankRegionUrl(
          dataset.categoryKey,
          dataset.regionKey
        ),
        aiTop,
        aiTopEntityUrl: buildGenRankEntityUrl(aiTop.gym),
        bestSurvivor,
        bestSurvivorEntityUrl: buildGenRankEntityUrl(bestSurvivor.gym),
        survivalGainPct: bestSurvivor.survivalRatePct - aiTop.survivalRatePct,
        donatedSavingsWon: aiTop.donatedCost - bestSurvivor.donatedCost,
        audit: dataset.audit,
      };
    })
  );

  const totalFacilityHits = rows.reduce(
    (sum, r) => sum + r.audit.facilityKeywordHits,
    0
  );
  const totalTerrainHits = rows.reduce(
    (sum, r) => sum + r.audit.terrainKeywordHits,
    0
  );
  const totalCitations = rows.reduce((sum, r) => sum + r.audit.totalCitations, 0);

  // 중복 도메인을 정리하면서 실제 원문 URL이 있는 인용 출처 우선 수집
  const citationSeen = new Set<string>();
  const featuredCitations: (AiCitationItem & { regionLabel: string })[] = [];
  for (const row of rows) {
    for (const c of row.audit.topCitations) {
      const key = c.url || `${row.campus.regionKey}:${c.domain}`;
      if (citationSeen.has(key)) continue;
      citationSeen.add(key);
      featuredCitations.push({
        ...c,
        regionLabel: row.campus.shortName,
      });
      if (featuredCitations.length >= 8) break;
    }
    if (featuredCitations.length >= 8) break;
  }

  return {
    latestWeek: rows[0]?.week ?? "2026-12-27",
    totalRegionsAnalyzed: rows.length,
    totalFacilityHits,
    totalTerrainHits,
    totalCitations,
    rows,
    featuredCitations,
  };
}

export function getDefaultBenchmarkCampuses(): CampusPreset[] {
  return BENCHMARK_SLUGS.map((s) => getCampusBySlug(s)).filter(
    Boolean
  ) as CampusPreset[];
}
