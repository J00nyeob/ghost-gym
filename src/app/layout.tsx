import type { Metadata } from "next";
import "./globals.css";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "3주 뒤 유령회원 — AI 추천 헬스장, 내 동선에서 등록하면 얼마 기부할까?",
    template: "%s | 3주 뒤 유령회원",
  },
  description:
    "AI가 뽑은 우리 동네 1위 헬스장·PT·필라테스. 집·학교·지하철 출구에서의 실제 도보 거리와 언덕 경사도를 검산해 3주 뒤 유령회원 확률과 예상 기부금을 계산합니다. 출처: GenRank.com",
  openGraph: {
    title: "3주 뒤 유령회원 — AI 추천 1위 헬스장 기부금 검산기",
    description:
      "AI 추천 1위 헬스장도 집에서 오르막 10분이면 3주 뒤 유령회원. 실제 도보 경로와 지형 경사도로 내 동선 생존 1위를 찾습니다.",
    type: "website",
    locale: "ko_KR",
    siteName: "3주 뒤 유령회원",
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko" className="dark">
      <body className="min-h-screen bg-[#090a0c] text-[#f5f7fa] antialiased selection:bg-[#d4ff00] selection:text-[#090a0c]">
        {children}
      </body>
    </html>
  );
}
