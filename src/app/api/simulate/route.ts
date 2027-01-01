import { NextResponse } from "next/server";
import { getCampusByRegionKey } from "@/data/campuses";
import { getRegionGymDataset } from "@/lib/genrank";
import { computeWalkRouteMetrics } from "@/lib/geo-engine";
import { calculateGhostSimulation } from "@/lib/ghost-calculator";
import { FitnessCategoryKey, LatLng, SimulationInput } from "@/lib/types";

interface SimulateBody {
  regionKey: string;
  categoryKey?: FitnessCategoryKey;
  origin: LatLng;
  originLabel?: string;
  stationCoord?: LatLng;
  stationLabel?: string;
  monthlyFee?: number;
  months?: number;
  weeklyGoal?: number;
  prefersEvening?: boolean;
  rainSensitive?: boolean;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as SimulateBody;
    if (!body.regionKey || !body.origin?.lat || !body.origin?.lng) {
      return NextResponse.json(
        { error: "출발 좌표와 지역 정보가 필요합니다." },
        { status: 400 }
      );
    }

    const categoryKey: FitnessCategoryKey = body.categoryKey ?? "services-fitness-gyms";
    const dataset = await getRegionGymDataset(body.regionKey, categoryKey);
    if (!dataset.gyms.length) {
      return NextResponse.json(
        {
          error: "해당 권역에 측정된 헬스장 데이터가 아직 없습니다.",
          dataset,
          results: [],
        },
        { status: 200 }
      );
    }

    const campus = getCampusByRegionKey(body.regionKey);
    const input: SimulationInput = {
      origin: body.origin,
      originLabel: body.originLabel || "내 출발지",
      stationCoord: body.stationCoord ?? campus?.stationCoord,
      stationLabel: body.stationLabel ?? campus?.subwayStation,
      monthlyFee: Math.max(20000, Math.min(500000, Number(body.monthlyFee ?? 65000))),
      months: Math.max(1, Math.min(24, Number(body.months ?? 6))),
      weeklyGoal: Math.max(1, Math.min(7, Number(body.weeklyGoal ?? 4))),
      prefersEvening: Boolean(body.prefersEvening ?? true),
      rainSensitive: Boolean(body.rainSensitive ?? true),
    };

    const results = await Promise.all(
      dataset.gyms.map(async (gym) => {
        const route = await computeWalkRouteMetrics(
          input.origin,
          gym.coord,
          input.stationCoord,
          campus?.baseElevationM ?? 35
        );
        return calculateGhostSimulation(gym, route, input);
      })
    );

    // 생존율 기준 최고 대안과 AI 1위 비교 요약 계산
    const bySurvival = [...results].sort(
      (a, b) => b.survivalRatePct - a.survivalRatePct
    );
    const aiTop = results.find((r) => r.gym.rank === 1) ?? results[0];
    const bestSurvivor = bySurvival[0];
    const savingsVsAiTop = Math.max(
      0,
      aiTop.donatedCost - bestSurvivor.donatedCost
    );

    return NextResponse.json({
      dataset,
      input,
      results,
      summary: {
        aiTopId: aiTop.gym.id,
        bestSurvivorId: bestSurvivor.gym.id,
        savingsVsAiTop,
        isAiTopBest: aiTop.gym.id === bestSurvivor.gym.id,
      },
    });
  } catch (error) {
    console.error("[/api/simulate] error:", error);
    return NextResponse.json(
      { error: "경로·고도 검산 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요." },
      { status: 500 }
    );
  }
}
