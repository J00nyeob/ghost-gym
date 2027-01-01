import type { Metadata } from "next";
import { getSiteUrl } from "@/lib/site-url";
import "./globals.css";

const SITE_URL = getSiteUrl();

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "3주 뒤 유령회원 — AI 추천 헬스장, 내 동선에서 등록하면 얼마 기부할까?",
    template: "%s | 3주 뒤 유령회원",
  },
  description:
    "새 학기·월급날 자취방·집 근처 헬스장 6개월 장기 결제 직전, AI 추천 1위 헬스장의 실제 도보 거리와 언덕 경사도를 검산해 3주 뒤 유령회원 확률과 예상 기부금을 계산합니다. 출처: GenRank.com",
  openGraph: {
    title: "3주 뒤 유령회원 — 헬스장 6개월 결제 직전, 내 동선 기부금 검산기",
    description:
      "AI 추천 1위 헬스장도 집에서 오르막 10분이면 3주 뒤 유령회원. 실제 보행 경로·지형 경사도로 내 동선 생존 1위와 2인 공평 헬스장을 찾습니다.",
    type: "website",
    locale: "ko_KR",
    siteName: "3주 뒤 유령회원",
  },
  twitter: {
    card: "summary_large_image",
    title: "3주 뒤 유령회원 — 헬스장 결제 전 실제 언덕·기부금 검산",
    description:
      "집에서 가는 길의 실제 도보 거리·언덕 경사로 유령회원 확률과 6개월 기부금을 미리 계산합니다. 출처: GenRank.com",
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
