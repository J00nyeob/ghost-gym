import { ImageResponse } from "next/og";
import { getGymByIdAcrossRegions } from "@/lib/genrank";

export const runtime = "nodejs";
export const alt = "3주 뒤 유령회원 — 지점별 유령 확률·예상 기부금 리포트";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function GymOpenGraphImage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const found = await getGymByIdAcrossRegions(decodeURIComponent(id));
  const gymName = found?.gym.name ?? "헬스장 상세 검산";
  const regionLabel = found?.gym.regionLabel ?? "서울";
  const rank = found?.gym.rank ?? 1;
  const week = found?.dataset.week ?? "2026-12-27";
  const mentions =
    found?.gym.mentions4w && found?.gym.trials4w
      ? `최근 4주 AI ${found.gym.mentions4w}/${found.gym.trials4w}회 언급`
      : "GenRank AI 추천 지점";

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          backgroundColor: "#0b0d11",
          color: "#f5f7fa",
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            fontSize: 22,
            color: "#9aa3b2",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div
              style={{
                width: 12,
                height: 12,
                borderRadius: 999,
                backgroundColor: "#2ee59d",
              }}
            />
            <span style={{ color: "#f5f7fa", fontWeight: 700 }}>
              3주 뒤 유령회원 · 지점 상세 검산
            </span>
          </div>
          <span>{`출처: GenRank.com (${week})`}</span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <span
              style={{
                fontSize: 22,
                fontWeight: 700,
                color: "#0b0d11",
                backgroundColor: "#2ee59d",
                padding: "6px 18px",
                borderRadius: 999,
              }}
            >
              {`${regionLabel} AI #${rank}`}
            </span>
            <span style={{ fontSize: 22, color: "#9aa3b2" }}>{mentions}</span>
          </div>
          <div
            style={{
              fontSize: 58,
              fontWeight: 800,
              lineHeight: 1.15,
              letterSpacing: "-0.03em",
            }}
          >
            {gymName}
          </div>
          <div style={{ fontSize: 25, color: "#cfd6e3", lineHeight: 1.4 }}>
            내 집에서 실제 도보 거리·언덕 경사도로 등록 전 유령회원 확률과 6개월
            예상 기부금을 검산합니다.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderTop: "1px solid rgba(255,255,255,0.1)",
            paddingTop: 28,
            fontSize: 20,
            color: "#646e80",
          }}
        >
          <span>TMAP 보행자 · Open-Meteo 30m DEM · GenRank API v2</span>
          <span style={{ color: "#ff8b73", fontWeight: 700 }}>
            AI 맹점 원문 · 대안 비교
          </span>
        </div>
      </div>
    ),
    { ...size }
  );
}
