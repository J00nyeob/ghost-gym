import { NextRequest, NextResponse } from "next/server";
import { CAMPUS_PRESETS, getCampusByRegionKey } from "@/data/campuses";
import { getRegionGymDataset } from "@/lib/genrank";
import {
  buildGenRankCategoryUrl,
  buildGenRankEntityUrl,
  buildGenRankRegionUrl,
} from "@/lib/genrank-links";
import { computeWalkRouteMetrics } from "@/lib/geo-engine";
import { calculateGhostSimulation } from "@/lib/ghost-calculator";
import {
  FitnessCategoryKey,
  LatLng,
  MateMatchGymItem,
  MateMatchResponse,
} from "@/lib/types";

interface MateMatchBody {
  regionKey?: string;
  categoryKey?: FitnessCategoryKey;
  homeA?: LatLng;
  homeALabel?: string;
  homeB?: LatLng;
  homeBLabel?: string;
  monthlyFee?: number;
  months?: number;
  weeklyGoal?: number;
  prefersEvening?: boolean;
  rainSensitive?: boolean;
}

function isValidCoord(c: unknown): c is LatLng {
  if (!c || typeof c !== "object") return false;
  const { lat, lng } = c as Record<string, unknown>;
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= 32 &&
    lat <= 39.5 &&
    lng >= 124 &&
    lng <= 132
  );
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as MateMatchBody;

    if (!isValidCoord(body.homeA) || !isValidCoord(body.homeB)) {
      return NextResponse.json(
        {
          error:
            "나와 친구 두 사람의 출발 좌표(위도·경도)가 모두 필요합니다. 주소를 먼저 검색해 주세요.",
        },
        { status: 400 }
      );
    }

    const regionKey = body.regionKey || CAMPUS_PRESETS[0].regionKey;
    const categoryKey: FitnessCategoryKey =
      body.categoryKey === "services-fitness-pt" ||
      body.categoryKey === "services-fitness-yoga"
        ? body.categoryKey
        : "services-fitness-gyms";

    const campus = getCampusByRegionKey(regionKey) ?? CAMPUS_PRESETS[0];
    const dataset = await getRegionGymDataset(regionKey, categoryKey);

    if (!dataset.gyms.length) {
      return NextResponse.json(
        { error: "해당 권역에 분석할 AI 추천 헬스장 데이터가 없습니다." },
        { status: 404 }
      );
    }

    const homeALabel = (body.homeALabel || "내 집").trim();
    const homeBLabel = (body.homeBLabel || "친구 집").trim();
    const monthlyFee = Math.max(
      10000,
      Math.min(1000000, Number(body.monthlyFee ?? 65000))
    );
    const months = Math.max(1, Math.min(24, Number(body.months ?? 6)));
    const weeklyGoal = Math.max(1, Math.min(7, Number(body.weeklyGoal ?? 4)));
    const prefersEvening = body.prefersEvening ?? true;
    const rainSensitive = body.rainSensitive ?? true;

    const targetGyms = dataset.gyms.slice(0, 6);

    const matches: MateMatchGymItem[] = await Promise.all(
      targetGyms.map(async (gym) => {
        const [routeA, routeB] = await Promise.all([
          computeWalkRouteMetrics(
            body.homeA!,
            gym.coord,
            undefined,
            campus.baseElevationM
          ),
          computeWalkRouteMetrics(
            body.homeB!,
            gym.coord,
            undefined,
            campus.baseElevationM
          ),
        ]);

        const personA = calculateGhostSimulation(gym, routeA, {
          origin: body.homeA!,
          originLabel: homeALabel,
          monthlyFee,
          months,
          weeklyGoal,
          prefersEvening,
          rainSensitive,
        });

        const personB = calculateGhostSimulation(gym, routeB, {
          origin: body.homeB!,
          originLabel: homeBLabel,
          monthlyFee,
          months,
          weeklyGoal,
          prefersEvening,
          rainSensitive,
        });

        const minSurvivalPct = Math.min(
          personA.survivalRatePct,
          personB.survivalRatePct
        );
        const avgSurvivalPct = Math.round(
          (personA.survivalRatePct + personB.survivalRatePct) / 2
        );
        const survivalGapPct = Math.abs(
          personA.survivalRatePct - personB.survivalRatePct
        );
        // 한 명만 극단적으로 유령회원이 되는 상황을 강하게 피하는 공평 생존 점수
        const fairnessScore = Math.round(
          minSurvivalPct * 0.65 + avgSurvivalPct * 0.35
        );

        return {
          gym,
          genrankEntityUrl: buildGenRankEntityUrl(gym),
          genrankRegionUrl: buildGenRankRegionUrl(
            dataset.categoryKey,
            dataset.regionKey
          ),
          personA,
          personB,
          fairnessScore,
          minSurvivalPct,
          avgSurvivalPct,
          survivalGapPct,
          combinedDonatedCost: personA.donatedCost + personB.donatedCost,
        };
      })
    );

    const aiTopMatch = matches[0];
    const sortedByFairness = [...matches].sort(
      (a, b) =>
        b.fairnessScore - a.fairnessScore ||
        a.survivalGapPct - b.survivalGapPct ||
        a.combinedDonatedCost - b.combinedDonatedCost
    );

    const payload: MateMatchResponse = {
      regionKey: dataset.regionKey,
      regionLabel: dataset.regionLabel,
      categoryKey: dataset.categoryKey,
      week: dataset.week,
      questionText: dataset.questionText,
      genrankCategoryUrl: buildGenRankCategoryUrl(dataset.categoryKey),
      genrankRegionUrl: buildGenRankRegionUrl(
        dataset.categoryKey,
        dataset.regionKey
      ),
      homeALabel,
      homeBLabel,
      aiTopMatch,
      fairestMatch: sortedByFairness[0],
      matches: sortedByFairness,
    };

    return NextResponse.json(payload);
  } catch (err) {
    console.error("[/api/mate-match] error:", err);
    return NextResponse.json(
      {
        error:
          "2인 헬스 메이트 경로를 계산하지 못했습니다. 잠시 후 다시 시도해 주세요.",
      },
      { status: 500 }
    );
  }
}
