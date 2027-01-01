import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight, ExternalLink, MapPin } from "lucide-react";
import { CAMPUS_PRESETS, getCampusByRegionKey } from "@/data/campuses";
import { getGymByIdAcrossRegions } from "@/lib/genrank";
import {
  buildGenRankCategoryUrl,
  buildGenRankEntityUrl,
  buildGenRankRegionUrl,
} from "@/lib/genrank-links";
import { computeWalkRouteMetrics } from "@/lib/geo-engine";
import { calculateGhostSimulation } from "@/lib/ghost-calculator";
import { GhostCharacterStage } from "@/components/GhostCharacterStage";
import { FITNESS_CATEGORY_META } from "@/lib/types";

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
    alternates: {
      canonical: `/gym/${encodeURIComponent(gym.id)}`,
    },
    openGraph: {
      title,
      description,
      type: "article",
      url: `/gym/${encodeURIComponent(gym.id)}`,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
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

  const entityUrl = buildGenRankEntityUrl(gym);
  const regionUrl = buildGenRankRegionUrl(gym.categoryKey, gym.regionKey);
  const categoryUrl = buildGenRankCategoryUrl(gym.categoryKey);

  return (
    <div className="min-h-screen bg-[#0b0d11] text-[#f5f7fa]">
      <header className="border-b border-white/[0.06]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between text-xs gap-3">
          <Link
            href={`/campus/${campus.slug}`}
            className="inline-flex items-center gap-1.5 font-medium text-[#cfd6e3] hover:text-white transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {campus.shortName} 전체 검산으로
          </Link>
          <a
            href={entityUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-medium text-[#9aa3b2] hover:text-[#2ee59d] transition-colors shrink-0"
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

        <section className="bg-[#13161d] border border-white/[0.08] rounded-[28px] p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold">
              AI 실제 추천 원문 vs 현장 접근성 팩트체크
            </h2>
            <span className="text-[11px] text-[#9aa3b2] tabular-nums">
              시설 언급 {dataset.audit.facilityKeywordHits}회 vs 언덕·경사 언급{" "}
              <strong className="text-[#ff5a36]">
                {dataset.audit.terrainKeywordHits}회
              </strong>
            </span>
          </div>

          <blockquote className="text-xs leading-relaxed text-[#cfd6e3] bg-[#0b0d11] p-4 rounded-2xl border border-white/[0.06]">
            &ldquo;{gym.aiReason}&rdquo;
          </blockquote>

          {dataset.audit.topCitations.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] text-[#9aa3b2]">
                AI 모델이 인용한 원문 출처 (디렉토리·블로그 비중{" "}
                <strong className="text-white">
                  {dataset.audit.directoryOrBlogRatioPct}%
                </strong>
                )
              </div>
              <div className="flex flex-wrap gap-2">
                {dataset.audit.topCitations.map((c) => {
                  const href =
                    c.url && /^https?:\/\//i.test(c.url)
                      ? c.url
                      : `https://${c.domain}`;
                  return (
                    <a
                      key={`${c.domain}-${c.title ?? ""}`}
                      href={href}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] bg-[#0b0d11] border border-white/[0.08] rounded-full text-[#cfd6e3] hover:text-[#2ee59d] hover:border-[#2ee59d]/35 transition-colors"
                    >
                      <span>{c.domain}</span>
                      <span className="text-[#646e80]">{c.count}회</span>
                      <ExternalLink className="w-3 h-3 text-[#646e80]" />
                    </a>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-2.5 pt-2">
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
              href={entityUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[#2ee59d]/12 border border-[#2ee59d]/30 text-[#2ee59d] rounded-full hover:bg-[#2ee59d]/20 transition-colors"
            >
              GenRank 지점 페이지
              <ArrowUpRight className="w-3.5 h-3.5" />
            </a>
            <a
              href={regionUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-white/[0.05] border border-white/[0.1] text-white rounded-full hover:bg-white/[0.1] transition-colors"
            >
              {gym.regionLabel} 순위
              <ArrowUpRight className="w-3.5 h-3.5" />
            </a>
            <a
              href={categoryUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-white/[0.05] border border-white/[0.1] text-[#cfd6e3] rounded-full hover:bg-white/[0.1] transition-colors"
            >
              {FITNESS_CATEGORY_META[gym.categoryKey]?.label ?? "헬스장"} 전체
              <ArrowUpRight className="w-3.5 h-3.5" />
            </a>
          </div>
        </section>

        <footer className="text-[11px] text-[#646e80] pt-4 border-t border-white/[0.06]">
          <strong className="text-[#cfd6e3]">출처: GenRank.com</strong> (측정{" "}
          {dataset.week}) · AI 추천 순위는 생성형 AI 응답 언급 기준이며 실제
          시설·서비스 품질을 보증하지 않습니다.
        </footer>
      </main>
    </div>
  );
}
