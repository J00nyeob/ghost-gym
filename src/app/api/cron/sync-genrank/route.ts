import { NextRequest, NextResponse } from "next/server";
import {
  checkLatestGenRankStatus,
  clearGenRankMemoryCache,
  getRegionGymDataset,
} from "@/lib/genrank";

const CORE_SYNC_REGIONS = [
  "seoul-seodaemun",
  "seoul-gwanak",
  "seoul-dongjak",
  "seoul-mapo",
  "seoul-gangnam",
];

/**
 * 매주 월요일 12:00 KST(03:00 UTC) 실행되는 주간 GenRank 최신화 크론 엔드포인트
 * - GenRank `/api/v2/runs?language=ko`로 새 측정 주를 감지
 * - 메모리 캐시를 비우고 핵심 5대 생활권 데이터를 재조회해 최신 주간 스냅샷을 예열합니다.
 */
export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (cronSecret) {
    const authHeader = req.headers.get("authorization");
    if (authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  try {
    const status = await checkLatestGenRankStatus(true);
    clearGenRankMemoryCache();

    const warmed = await Promise.all(
      CORE_SYNC_REGIONS.map(async (regionKey) => {
        const ds = await getRegionGymDataset(regionKey, "services-fitness-gyms");
        return {
          regionKey,
          week: ds.week,
          gymsCount: ds.gyms.length,
          sourceMode: ds.sourceMode,
        };
      })
    );

    return NextResponse.json({
      ok: true,
      status,
      warmed,
      syncedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error("[/api/cron/sync-genrank] failed:", err);
    return NextResponse.json(
      { ok: false, error: "주간 GenRank 동기화 중 오류가 발생했습니다." },
      { status: 500 }
    );
  }
}
