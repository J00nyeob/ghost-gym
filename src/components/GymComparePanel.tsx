"use client";

import Link from "next/link";
import {
  ArrowRightLeft,
  ArrowUpRight,
  Bookmark,
  Check,
  Navigation,
  Scale,
} from "lucide-react";
import { buildGenRankEntityUrl } from "@/lib/genrank-links";
import { getGhostStageByHp } from "@/lib/ghost-stages";
import { GhostSimulationResult, LatLng } from "@/lib/types";

interface Props {
  primary: GhostSimulationResult;
  alternative: GhostSimulationResult;
  origin: LatLng;
  originLabel: string;
  months: number;
  allCandidates: GhostSimulationResult[];
  onChangeAlternativeId: (id: string) => void;
  onAdoptAlternative: (id: string) => void;
  onSaveGym: (result: GhostSimulationResult) => void;
  isSaved: (gymId: string) => boolean;
}

function buildNaverWalkHref(
  origin: LatLng,
  originLabel: string,
  dest: LatLng,
  destLabel: string
): string {
  const params = new URLSearchParams({
    slng: String(origin.lng),
    slat: String(origin.lat),
    stext: originLabel,
    elng: String(dest.lng),
    elat: String(dest.lat),
    etext: destLabel,
    menu: "route",
    pathType: "3",
  });
  return `https://map.naver.com/index.nhn?${params.toString()}`;
}

export function GymComparePanel({
  primary,
  alternative,
  origin,
  originLabel,
  months,
  allCandidates,
  onChangeAlternativeId,
  onAdoptAlternative,
  onSaveGym,
  isSaved,
}: Props) {
  const primaryStage = getGhostStageByHp(primary.willpowerEnd);
  const altStage = getGhostStageByHp(alternative.willpowerEnd);

  const survivalDiff = alternative.survivalRatePct - primary.survivalRatePct;
  const donationSaved = primary.donatedCost - alternative.donatedCost;
  const chickenCount = Math.abs(donationSaved / 22000).toFixed(1);

  const otherChoices = allCandidates.filter((c) => c.gym.id !== primary.gym.id);

  const renderCard = (
    res: GhostSimulationResult,
    tag: string,
    accentBorder: boolean
  ) => {
    const st = getGhostStageByHp(res.willpowerEnd);
    const saved = isSaved(res.gym.id);
    const entityUrl = buildGenRankEntityUrl(res.gym);

    return (
      <div
        className={`bg-[#0b0d11] rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 border ${
          accentBorder ? "border-[#2ee59d]/30" : "border-white/[0.07]"
        }`}
      >
        <div className="space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span
                  className={`px-2 py-0.5 rounded-full font-bold ${
                    accentBorder
                      ? "bg-[#2ee59d]/15 text-[#2ee59d]"
                      : "bg-white/[0.07] text-[#cfd6e3]"
                  }`}
                >
                  {tag}
                </span>
                <span className="text-[#646e80]">
                  {res.gym.rank > 0 ? `AI #${res.gym.rank}` : "직접 선택"}
                </span>
              </div>
              <h4 className="text-base font-bold text-[#f5f7fa] truncate">
                {res.gym.name}
              </h4>
            </div>
            <img
              src={st.imageSrc}
              alt={st.shortTitle}
              className="w-12 h-12 object-contain shrink-0"
            />
          </div>

          <dl className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-xl bg-[#13161d] px-3 py-2.5">
              <dt className="text-[10px] text-[#646e80]">출석 생존율</dt>
              <dd
                className="text-base font-bold tabular-nums mt-0.5"
                style={{ color: st.accent }}
              >
                {res.survivalRatePct}%
              </dd>
            </div>
            <div className="rounded-xl bg-[#13161d] px-3 py-2.5">
              <dt className="text-[10px] text-[#646e80]">
                {months}개월 예상 기부
              </dt>
              <dd className="text-base font-bold tabular-nums text-[#f5f7fa] mt-0.5">
                {res.donatedCost.toLocaleString()}원
              </dd>
            </div>
            <div className="rounded-xl bg-[#13161d] px-3 py-2">
              <dt className="text-[10px] text-[#646e80]">도보 거리 · 시간</dt>
              <dd className="text-xs font-semibold text-[#cfd6e3] tabular-nums mt-0.5">
                {res.route.distanceM}m · {res.route.durationMin}분
              </dd>
            </div>
            <div className="rounded-xl bg-[#13161d] px-3 py-2">
              <dt className="text-[10px] text-[#646e80]">오르막 · 최대 경사</dt>
              <dd className="text-xs font-semibold text-[#cfd6e3] tabular-nums mt-0.5">
                +{res.route.elevationGainM}m · {res.route.maxGradePct}%
              </dd>
            </div>
          </dl>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/[0.06]">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onSaveGym(res)}
              className={`px-3 py-1.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                saved
                  ? "bg-[#2ee59d]/15 text-[#2ee59d] border border-[#2ee59d]/30"
                  : "bg-white/[0.06] text-[#cfd6e3] hover:bg-white/[0.12]"
              }`}
            >
              {saved ? (
                <>
                  <Check className="w-3 h-3" />
                  보관됨
                </>
              ) : (
                <>
                  <Bookmark className="w-3 h-3" />
                  후보 저장
                </>
              )}
            </button>
            <a
              href={buildNaverWalkHref(
                origin,
                originLabel,
                res.gym.coord,
                res.gym.name
              )}
              target="_blank"
              rel="noreferrer"
              className="px-2.5 py-1.5 rounded-full bg-white/[0.04] border border-white/[0.08] text-[11px] text-[#9aa3b2] hover:text-white inline-flex items-center gap-1"
            >
              <Navigation className="w-3 h-3 text-[#2ee59d]" />
              도보 길찾기
            </a>
          </div>

          <div className="flex items-center gap-2 text-[11px]">
            {res.gym.rank > 0 && (
              <Link
                href={`/gym/${encodeURIComponent(res.gym.id)}`}
                className="text-[#646e80] hover:text-white"
              >
                상세
              </Link>
            )}
            <a
              href={entityUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-0.5 text-[#9aa3b2] hover:text-[#2ee59d]"
            >
              GenRank
              <ArrowUpRight className="w-3 h-3" />
            </a>
          </div>
        </div>
      </div>
    );
  };

  return (
    <section
      aria-label="A vs B 대안 헬스장 나란히 비교"
      className="scroll-mt-20 bg-[#13161d] border border-white/[0.08] rounded-[28px] p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/[0.07]">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2ee59d]">
            <Scale className="w-3.5 h-3.5" />
            <span>등록 전 바로 비교 · A vs B 대안 검산</span>
          </div>
          <h3 className="text-base sm:text-lg font-bold text-[#f5f7fa]">
            {donationSaved > 0 ? (
              <>
                <span className="text-[#2ee59d]">{alternative.gym.name}</span>
                으로 바꾸면 {months}개월에{" "}
                <span className="text-[#2ee59d] tabular-nums">
                  {donationSaved.toLocaleString()}원
                </span>
                (치킨 {chickenCount}마리)을 아낍니다
              </>
            ) : donationSaved === 0 ? (
              <>두 지점의 예상 기부금이 동일합니다 — 언덕과 귀가 동선을 비교하세요</>
            ) : (
              <>
                현재 선택한{" "}
                <span className="text-[#2ee59d]">{primary.gym.name}</span>이(가)
                비교 대안보다 {Math.abs(donationSaved).toLocaleString()}원 더
                유리합니다
              </>
            )}
          </h3>
        </div>

        {otherChoices.length > 0 && (
          <label className="flex items-center gap-2 text-xs text-[#9aa3b2] shrink-0">
            <span className="sr-only">비교할 대안 헬스장 선택</span>
            <select
              value={alternative.gym.id}
              onChange={(e) => onChangeAlternativeId(e.target.value)}
              className="bg-[#0b0d11] border border-white/[0.12] rounded-xl px-3 py-2 text-xs text-[#f5f7fa] focus:outline-none focus:border-[#2ee59d]"
            >
              {otherChoices.map((c) => (
                <option key={c.gym.id} value={c.gym.id}>
                  비교 대상: {c.gym.rank > 0 ? `AI #${c.gym.rank} ` : ""}
                  {c.gym.name} (생존 {c.survivalRatePct}%)
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {renderCard(primary, "A · 현재 선택", donationSaved <= 0)}
        {renderCard(alternative, "B · 비교 대안", donationSaved > 0)}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="text-xs text-[#9aa3b2]">
          생존율 차이:{" "}
          <strong
            className={
              survivalDiff > 0
                ? "text-[#2ee59d]"
                : survivalDiff < 0
                  ? "text-[#ff8b73]"
                  : "text-white"
            }
          >
            {survivalDiff > 0 ? `+${survivalDiff}%p` : `${survivalDiff}%p`}
          </strong>{" "}
          · 등급 변화: {primaryStage.shortTitle} → {altStage.shortTitle}
        </div>
        {alternative.gym.id !== primary.gym.id && (
          <button
            type="button"
            onClick={() => onAdoptAlternative(alternative.gym.id)}
            className="px-4 py-2 rounded-full bg-[#f5f7fa] text-[#0b0d11] text-xs font-bold hover:bg-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowRightLeft className="w-3.5 h-3.5" />B 대안으로 영수증 전환하기
          </button>
        )}
      </div>
    </section>
  );
}
