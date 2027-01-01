import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight, MapPin } from "lucide-react";
import { CAMPUS_PRESETS, getCampusByRegionKey } from "@/data/campuses";
import { getGymByIdAcrossRegions } from "@/lib/genrank";
import { computeWalkRouteMetrics } from "@/lib/geo-engine";
import { calculateGhostSimulation } from "@/lib/ghost-calculator";
import { GhostCharacterStage } from "@/components/GhostCharacterStage";

export const revalidate = 3600;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const found = await getGymByIdAcrossRegions(decodeURIComponent(id));
  if (!found) return {};

  const { gym } = found;
  const title = `${gym.name} (AI ${gym.rank}위) 유령회원 · 기부금 검산`;
  const description = `${gym.regionLabel} AI 추천 ${gym.rank}위 ${gym.name}의 실제 도보 거리·언덕 경사도와 6개월 예상 기부금 검산 리포트. 출처: GenRank.com (${gym.week})`;

  return {
    title,
    description,
    openGraph: { title, description, type: "article" },
  };
}

export default async function GymDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const found = await getGymByIdAcrossRegions(decodeURIComponent(id));
  if (!found) notFound();

  const { dataset, gym } = found;
  const campus = getCampusByRegionKey(gym.regionKey) ?? CAMPUS_PRESETS[0];

  const route = await computeWalkRouteMetrics(
    campus.campusCenter,
    gym.coord,
    campus.stationCoord,
    campus.baseElevationM
  );
  const result = calculateGhostSimulation(gym, route, {
    origin: campus.campusCenter,
    originLabel: campus.shortName,
    stationCoord: campus.stationCoord,
    stationLabel: campus.subwayStation,
    monthlyFee: gym.monthlyFeeEstimate ?? 65000,
    months: 6,
    weeklyGoal: 4,
    prefersEvening: true,
    rainSensitive: true,
  });

  return (
    <div className="min-h-screen bg-[#0b0d11] text-[#f5f7fa]">
      <header className="border-b border-white/[0.06]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between text-xs">
          <Link
            href={`/campus/${campus.slug}`}
            className="inline-flex items-center gap-1.5 font-medium text-[#cfd6e3] hover:text-white transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {campus.shortName} 전체 검산으로
          </Link>
          <a
            href={gym.genrankUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-medium text-[#9aa3b2] hover:text-[#2ee59d] transition-colors"
          >
            출처: GenRank.com ({dataset.week})
            <ArrowUpRight className="w-3 h-3" />
          </a>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-6">
        <div className="space-y-2">
          <p className="text-xs font-medium text-[#2ee59d]">
            {campus.name} · 질문 &ldquo;{gym.questionText}&rdquo;
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.025em]">
            {gym.name} — {result.verdictHeadline}
          </h1>
          <p className="text-sm text-[#9aa3b2]">{result.verdictSubline}</p>
        </div>

        <GhostCharacterStage result={result} originLabel={campus.shortName} />

        <section className="bg-[#13161d] border border-white/[0.08] rounded-[28px] p-6 space-y-4">
          <h2 className="text-sm font-bold">AI 실제 추천 문장 vs 현장 접근성</h2>
          <p className="text-xs leading-relaxed text-[#cfd6e3] bg-[#0b0d11] p-4 rounded-2xl border border-white/[0.06]">
            &ldquo;{gym.aiReason}&rdquo;
          </p>
          <div className="flex flex-wrap gap-2.5">
            <a
              href={`https://map.naver.com/p/search/${encodeURIComponent(
                `${gym.regionLabel} ${gym.name}`
              )}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold bg-[#f5f7fa] text-[#0b0d11] rounded-full hover:bg-white transition-colors"
            >
              <MapPin className="w-3.5 h-3.5" />
              네이버 지도 길찾기
            </a>
            <a
              href={gym.genrankUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-white/[0.05] border border-white/[0.1] text-white rounded-full hover:bg-white/[0.1] transition-colors"
            >
              GenRank 원천 순위 확인
              <ArrowUpRight className="w-3.5 h-3.5" />
            </a>
          </div>
        </section>

        <footer className="text-[11px] text-[#646e80] pt-4 border-t border-white/[0.06]">
          <strong className="text-[#cfd6e3]">출처: GenRank.com</strong> (측정{" "}
          {dataset.week}) · AI 추천 순위는 생성형 AI 응답 언급 기준이며 실제 시설·서비스 품질을 보증하지 않습니다.
        </footer>
      </main>
    </div>
  );
}
