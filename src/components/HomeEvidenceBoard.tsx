"use client";

import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  ExternalLink,
  FileSearch,
  MapPin,
  Quote,
  Scale,
  TrendingUp,
} from "lucide-react";
import { getGhostStageByHp } from "@/lib/ghost-stages";
import {
  buildGenRankCategoryUrl,
  buildGenRankRegionUrl,
} from "@/lib/genrank-links";
import {
  FITNESS_CATEGORY_META,
  FitnessCategoryKey,
  HomeBenchmarkReport,
  HomeBenchmarkRow,
} from "@/lib/types";

interface Props {
  report: HomeBenchmarkReport;
  onSelectCampus: (slug: string) => void;
  onOpenCompareFromRow: (row: HomeBenchmarkRow) => void;
}

const ALL_CATEGORIES: FitnessCategoryKey[] = [
  "services-fitness-gyms",
  "services-fitness-pt",
  "services-fitness-yoga",
];

export function HomeEvidenceBoard({
  report,
  onSelectCampus,
  onOpenCompareFromRow,
}: Props) {
  return (
    <section
      id="live-evidence-board"
      aria-label="서울 5대 생활권 실측 리포트 및 AI 원문 근거"
      className="scroll-mt-20 border-t border-white/[0.06] bg-[#0d1016]"
    >
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-14 sm:py-18 space-y-12">
        {/* ==================== 1. 서울 5대 생활권 실측 리포트 ==================== */}
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-2 max-w-2xl">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#2ee59d]">
                <TrendingUp className="w-3.5 h-3.5" />
                <span>
                  실측 데이터 보드 · GenRank {report.latestWeek} 측정 주 기준
                </span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-[-0.025em] leading-snug text-[#f5f7fa]">
                서울 5대 생활권 AI 1위 헬스장,
                <br className="hidden sm:inline" /> 실제 걸어보면 6개월에 얼마를
                기부할까?
              </h2>
              <p className="text-xs sm:text-sm text-[#9aa3b2] leading-relaxed">
                월 6.5만 원 · 6개월 등록(총 39만 원) 기준으로 각 생활권 중심에서
                AI 1위 지점과 같은 동네 생존 1위 대안의 실제 보행 경로·언덕
                경사를 미리 계산했습니다.
              </p>
            </div>

            {/* 카테고리별 GenRank 원천 링크 */}
            <div className="flex flex-wrap items-center gap-1.5">
              {ALL_CATEGORIES.map((cat) => (
                <a
                  key={cat}
                  href={buildGenRankCategoryUrl(cat)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white/[0.04] border border-white/[0.08] text-[11px] font-medium text-[#cfd6e3] hover:text-[#2ee59d] hover:border-[#2ee59d]/35 transition-colors"
                >
                  GenRank {FITNESS_CATEGORY_META[cat].shortLabel}
                  <ArrowUpRight className="w-3 h-3" />
                </a>
              ))}
            </div>
          </div>

          {/* 5대 권역 실측 카드 리스트 */}
          <div className="grid grid-cols-1 gap-3.5">
            {report.rows.map((row) => {
              const aiStage = getGhostStageByHp(row.aiTop.willpowerEnd);
              const altStage = getGhostStageByHp(row.bestSurvivor.willpowerEnd);
              const isSameGym = row.aiTop.gym.id === row.bestSurvivor.gym.id;

              return (
                <article
                  key={row.campus.slug}
                  className="bg-[#13161d] border border-white/[0.08] rounded-[24px] p-5 sm:p-6 space-y-4 hover:border-white/[0.15] transition-colors"
                >
                  {/* 상단 행: 권역명 + 질문 + 권역 GenRank 링크 */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.06]">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <Link
                        href={`/campus/${row.campus.slug}`}
                        className="text-sm sm:text-base font-bold text-[#f5f7fa] hover:text-[#2ee59d] transition-colors"
                      >
                        {row.campus.name}
                      </Link>
                      <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-white/[0.05] text-[#9aa3b2]">
                        {row.campus.regionLabel}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <a
                        href={row.genrankRegionUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[#9aa3b2] hover:text-[#2ee59d] transition-colors font-medium"
                      >
                        GenRank {row.campus.regionLabel} 순위
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <span className="text-white/15">·</span>
                      <span className="text-[#646e80] tabular-nums">
                        {row.week}
                      </span>
                    </div>
                  </div>

                  {/* 중단: AI 1위 vs 같은 동네 생존 1위 대안 비교 */}
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
                    {/* AI 1위 실측 */}
                    <div className="md:col-span-6 bg-[#0b0d11] border border-white/[0.06] rounded-2xl p-4 flex flex-col justify-between gap-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-1.5 text-[11px]">
                            <span className="px-2 py-0.5 rounded-full bg-[#ff5a36]/15 text-[#ff8b73] font-bold">
                              AI #1
                            </span>
                            {row.aiTop.gym.mentions4w ? (
                              <span className="text-[#9aa3b2] tabular-nums">
                                4주 {row.aiTop.gym.mentions4w}/
                                {row.aiTop.gym.trials4w || 24}회 언급
                              </span>
                            ) : null}
                          </div>
                          <Link
                            href={`/gym/${encodeURIComponent(row.aiTop.gym.id)}`}
                            className="block text-base font-bold text-[#f5f7fa] hover:text-[#2ee59d] truncate"
                          >
                            {row.aiTop.gym.name}
                          </Link>
                          <div className="text-xs text-[#9aa3b2]">
                            도보 {row.aiTop.route.distanceM}m (
                            {row.aiTop.route.durationMin}분) · 오르막 +
                            {row.aiTop.route.elevationGainM}m · 최대{" "}
                            {row.aiTop.route.maxGradePct}%
                          </div>
                        </div>
                        <img
                          src={aiStage.imageSrc}
                          alt={aiStage.shortTitle}
                          className="w-12 h-12 object-contain shrink-0"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-white/[0.06]">
                        <div className="flex items-center gap-3 text-xs tabular-nums">
                          <span>
                            미출석{" "}
                            <strong
                              className="font-bold"
                              style={{ color: aiStage.accent }}
                            >
                              {row.aiTop.ghostProbabilityPct}%
                            </strong>
                          </span>
                          <span className="text-white/15">|</span>
                          <span>
                            6개월 기부{" "}
                            <strong className="text-[#ff8b73] font-bold">
                              {row.aiTop.donatedCost.toLocaleString()}원
                            </strong>
                          </span>
                        </div>
                        <a
                          href={row.aiTopEntityUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#9aa3b2] hover:text-white"
                        >
                          GenRank 지점
                          <ArrowUpRight className="w-3 h-3" />
                        </a>
                      </div>
                    </div>

                    {/* 비교 대안 실측 (생존 1위 대안 또는 같은 동네 차선 비교) */}
                    <div
                      className={`md:col-span-6 bg-[#0b0d11] rounded-2xl p-4 flex flex-col justify-between gap-3 border ${
                        row.donatedSavingsWon > 0
                          ? "border-[#2ee59d]/25"
                          : "border-white/[0.07]"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span
                              className={`px-2 py-0.5 rounded-full font-bold ${
                                row.donatedSavingsWon > 0
                                  ? "bg-[#2ee59d]/15 text-[#2ee59d]"
                                  : "bg-white/[0.08] text-[#cfd6e3]"
                              }`}
                            >
                              {isSameGym
                                ? "AI #1 단독 후보"
                                : row.donatedSavingsWon > 0
                                  ? `생존 1위 대안 · AI #${row.bestSurvivor.gym.rank}`
                                  : `차선 비교 대안 · AI #${row.bestSurvivor.gym.rank}`}
                            </span>
                            {row.donatedSavingsWon > 0 ? (
                              <span className="text-[#2ee59d] font-semibold tabular-nums">
                                6개월{" "}
                                {row.donatedSavingsWon.toLocaleString()}원 절약
                              </span>
                            ) : row.donatedSavingsWon < 0 ? (
                              <span className="text-[#9aa3b2] tabular-nums">
                                AI #1 대비{" "}
                                {Math.abs(
                                  row.donatedSavingsWon
                                ).toLocaleString()}
                                원 추가 기부
                              </span>
                            ) : null}
                          </div>
                          <Link
                            href={`/gym/${encodeURIComponent(row.bestSurvivor.gym.id)}`}
                            className="block text-base font-bold text-[#f5f7fa] hover:text-[#2ee59d] truncate"
                          >
                            {row.bestSurvivor.gym.name}
                          </Link>
                          <div className="text-xs text-[#9aa3b2]">
                            도보 {row.bestSurvivor.route.distanceM}m (
                            {row.bestSurvivor.route.durationMin}분) · 오르막 +
                            {row.bestSurvivor.route.elevationGainM}m · 최대{" "}
                            {row.bestSurvivor.route.maxGradePct}%
                          </div>
                        </div>
                        <img
                          src={altStage.imageSrc}
                          alt={altStage.shortTitle}
                          className="w-12 h-12 object-contain shrink-0"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-white/[0.06]">
                        <div className="flex items-center gap-3 text-xs tabular-nums">
                          <span>
                            출석 생존{" "}
                            <strong className="text-[#2ee59d] font-bold">
                              {row.bestSurvivor.survivalRatePct}%
                            </strong>
                          </span>
                          <span className="text-white/15">|</span>
                          <span>
                            6개월 기부{" "}
                            <strong className="text-[#cfd6e3] font-bold">
                              {row.bestSurvivor.donatedCost.toLocaleString()}원
                            </strong>
                          </span>
                        </div>
                        <a
                          href={row.bestSurvivorEntityUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#9aa3b2] hover:text-[#2ee59d]"
                        >
                          GenRank 지점
                          <ArrowUpRight className="w-3 h-3" />
                        </a>
                      </div>
                    </div>
                  </div>

                  {/* 하단 액션 바: 바로 내 동선 검산 / A vs B 비교 */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="text-[11px] text-[#646e80]">
                      AI 답변 키워드 검산: 시설·가격{" "}
                      <strong className="text-[#cfd6e3]">
                        {row.audit.facilityKeywordHits}회
                      </strong>{" "}
                      vs 언덕·경사{" "}
                      <strong className="text-[#ff8b73]">
                        {row.audit.terrainKeywordHits}회
                      </strong>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenCompareFromRow(row)}
                        className="px-3.5 py-1.5 rounded-full bg-white/[0.05] border border-white/[0.1] text-xs font-semibold text-[#f5f7fa] hover:bg-white/[0.1] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Scale className="w-3.5 h-3.5 text-[#2ee59d]" />A vs B
                        바로 비교
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectCampus(row.campus.slug)}
                        className="px-3.5 py-1.5 rounded-full bg-[#f5f7fa] text-[#0b0d11] text-xs font-bold hover:bg-white inline-flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <MapPin className="w-3.5 h-3.5" />이 동네로 검산하기
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>

        {/* ==================== 2. AI 원문 답변 & 인용 출처 근거 보드 ==================== */}
        <div
          id="ai-evidence-quotes"
          className="bg-[#13161d] border border-white/[0.08] rounded-[28px] p-5 sm:p-7 space-y-6"
        >
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-white/[0.07]">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#ff8b73]">
                <FileSearch className="w-3.5 h-3.5" />
                <span>AI 6개 모델 원문 응답 전수 검증</span>
              </div>
              <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-[#f5f7fa]">
                왜 &ldquo;시설 언급 {report.totalFacilityHits}회 vs 가는 길{" "}
                {report.totalTerrainHits}회&rdquo;인가요?
              </h3>
              <p className="text-xs sm:text-sm text-[#9aa3b2]">
                GenRank API v2가 수집한 서울 5대 생활권 AI 6개 모델의 실제
                답변 원문과 인용 출처({report.totalCitations}건)를 그대로
                공개합니다.
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0 bg-[#0b0d11] border border-white/[0.07] rounded-2xl px-4 py-3">
              <div>
                <div className="text-[10px] text-[#9aa3b2]">시설·가격 언급</div>
                <div className="text-xl font-bold tabular-nums text-[#f5f7fa]">
                  {report.totalFacilityHits}회
                </div>
              </div>
              <div className="h-7 w-px bg-white/[0.08]" />
              <div>
                <div className="text-[10px] text-[#ff9b85]">언덕·경사 언급</div>
                <div className="text-xl font-bold tabular-nums text-[#ff5a36]">
                  {report.totalTerrainHits}회
                </div>
              </div>
            </div>
          </div>

          {/* 실제 AI 원문 발췌 3건 */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {report.rows.slice(0, 3).map((row) => (
              <div
                key={`quote-${row.campus.slug}`}
                className="bg-[#0b0d11] border border-white/[0.06] rounded-2xl p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-[#2ee59d]">
                      {row.campus.shortName} · AI #1
                    </span>
                    <span className="text-[#646e80] tabular-nums">
                      시설 {row.audit.facilityKeywordHits}회 / 경사{" "}
                      {row.audit.terrainKeywordHits}회
                    </span>
                  </div>
                  <div className="text-xs font-bold text-[#f5f7fa]">
                    {row.aiTop.gym.name}
                  </div>
                  <blockquote className="text-xs leading-relaxed text-[#cfd6e3] space-y-2">
                    <p className="flex gap-1.5">
                      <Quote className="w-3.5 h-3.5 text-[#646e80] shrink-0 mt-0.5" />
                      <span>&ldquo;{row.aiTop.gym.aiReason}&rdquo;</span>
                    </p>
                  </blockquote>
                  <div className="text-[11px] text-[#ff9b85]/90 bg-[#ff5a36]/8 border border-[#ff5a36]/15 rounded-xl px-3 py-2 leading-relaxed">
                    AI 자체 주의 문구: &ldquo;{row.audit.sampleBlindspotQuote}
                    &rdquo;
                  </div>
                </div>
                <div className="flex items-center justify-between pt-2.5 border-t border-white/[0.06] text-[11px]">
                  <a
                    href={row.aiTopEntityUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[#cfd6e3] hover:text-[#2ee59d] font-medium"
                  >
                    GenRank 지점 원문
                    <ArrowUpRight className="w-3 h-3" />
                  </a>
                  <a
                    href={buildGenRankRegionUrl(
                      row.categoryKey,
                      row.campus.regionKey
                    )}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#646e80] hover:text-white"
                  >
                    권역 순위
                  </a>
                </div>
              </div>
            ))}
          </div>

          {/* 실제 AI 인용 출처 링크 모음 */}
          {report.featuredCitations.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-[#cfd6e3]">
                  AI 모델이 실제로 인용한 웹 출처 원문 링크
                </div>
                <span className="text-[11px] text-[#646e80]">
                  지도 디렉토리·블로그 후기 위주 → 집 앞 경사도 정보 부재
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {report.featuredCitations.map((c, idx) => {
                  const safeHref =
                    c.url && /^https?:\/\//i.test(c.url)
                      ? c.url
                      : `https://${c.domain}`;
                  return (
                    <a
                      key={`${c.domain}-${idx}`}
                      href={safeHref}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[#0b0d11] border border-white/[0.06] hover:border-white/[0.18] transition-colors group"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[#e6ebf2] group-hover:text-[#2ee59d] truncate">
                          {c.title || c.domain}
                        </div>
                        <div className="text-[11px] text-[#646e80] truncate">
                          {c.regionLabel} · {c.domain} · {c.type || "web"}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 text-[11px] text-[#9aa3b2] tabular-nums">
                        <span>{c.count}회</span>
                        <ExternalLink className="w-3 h-3 text-[#646e80] group-hover:text-white" />
                      </div>
                    </a>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
