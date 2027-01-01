import { NextResponse } from "next/server";
import { getRegionGymDataset } from "@/lib/genrank";

export async function GET(
  _req: Request,
  context: { params: Promise<{ regionKey: string }> }
) {
  try {
    const { regionKey } = await context.params;
    const dataset = await getRegionGymDataset(regionKey);
    return NextResponse.json(dataset, {
      headers: {
        "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
      },
    });
  } catch (error) {
    console.error("[/api/region] error:", error);
    return NextResponse.json(
      { error: "지역 헬스장 데이터를 불러오는 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요." },
      { status: 500 }
    );
  }
}
