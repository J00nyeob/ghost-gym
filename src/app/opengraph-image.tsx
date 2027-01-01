import { ImageResponse } from "next/og";

export const runtime = "edge";
export const alt = "3주 뒤 유령회원 — AI 추천 헬스장 실제 언덕 · 기부금 검산기";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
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
              3주 뒤 유령회원
            </span>
          </div>
          <span>출처: GenRank.com · 전국 69개 권역</span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 6,
              fontSize: 60,
              fontWeight: 800,
              lineHeight: 1.15,
              letterSpacing: "-0.03em",
            }}
          >
            <span>헬스장 3주 만에 안 가는 이유,</span>
            <span style={{ color: "#ff5a36" }}>
              결국 집에서 가는 길입니다.
            </span>
          </div>
          <div style={{ fontSize: 25, color: "#9aa3b2", lineHeight: 1.4 }}>
            실제 도보 경로 · 30m DEM 언덕 경사도로 등록 전 예상 기부금을
            검산합니다.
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
          <span>TMAP 보행자 · Open-Meteo 30m 고도 · GenRank API v2</span>
          <span style={{ color: "#2ee59d", fontWeight: 700 }}>
            AI 맹점 팩트체크 · 2인 헬스 메이트
          </span>
        </div>
      </div>
    ),
    { ...size }
  );
}
