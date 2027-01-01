import { ImageResponse } from "next/og";
import { getCampusBySlug } from "@/data/campuses";

export const runtime = "edge";
export const alt = "3주 뒤 유령회원 — 권역별 헬스장 유령 확률·기부금 검산";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function CampusOpenGraphImage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const campus = getCampusBySlug(slug);
  const title = campus?.name ?? "우리 동네 생활권";
  const regionLabel = campus?.regionLabel ?? "전국 69개 권역";
  const hillNote =
    campus?.hillNote ?? "실제 보행 경로와 30m 지형 경사도로 출석 생존율 검산";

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
                backgroundColor: "#ff5a36",
              }}
            />
            <span style={{ color: "#f5f7fa", fontWeight: 700 }}>
              3주 뒤 유령회원 · 권역 리포트
            </span>
          </div>
          <span>{`출처: GenRank.com · ${regionLabel}`}</span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div
            style={{
              fontSize: 26,
              color: "#2ee59d",
              fontWeight: 700,
            }}
          >
            {title}
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 6,
              fontSize: 56,
              fontWeight: 800,
              lineHeight: 1.15,
              letterSpacing: "-0.03em",
            }}
          >
            <span>AI 추천 1위 헬스장,</span>
            <span style={{ color: "#ff5a36" }}>
              실제 걸어보면 얼마 기부할까?
            </span>
          </div>
          <div style={{ fontSize: 24, color: "#9aa3b2", lineHeight: 1.4 }}>
            {hillNote}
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
          <span style={{ color: "#f5f7fa", fontWeight: 700 }}>
            {campus?.subwayStation ?? "권역별 실측"}
          </span>
        </div>
      </div>
    ),
    { ...size }
  );
}
