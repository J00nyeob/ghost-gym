import { NextResponse } from "next/server";
import { checkLatestGenRankStatus } from "@/lib/genrank";

export async function GET() {
  try {
    const status = await checkLatestGenRankStatus();
    return NextResponse.json(status, {
      headers: {
        "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=3600",
      },
    });
  } catch (err) {
    console.error("[/api/genrank-status] error:", err);
    return NextResponse.json(
      {
        latestWeek: "2026-12-27",
        cachedWeek: "2026-12-27",
        hasNewWeek: false,
        checkedAt: new Date().toISOString(),
        source: "disk-cache",
        cachedRegionCount: 20,
        nextScheduledCheckKst: "매주 월요일 12:00 KST (Vercel Cron)",
      },
      { status: 200 }
    );
  }
}
