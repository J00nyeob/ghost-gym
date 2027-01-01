"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Check,
  Link2,
  Loader2,
  Search,
  Sparkles,
  Users,
} from "lucide-react";
import { ApiStateNotice } from "@/components/ApiStateNotice";
import { getGhostStageByHp } from "@/lib/ghost-stages";
import {
  FitnessCategoryKey,
  LatLng,
  MateMatchResponse,
  ResolvedLocationResult,
} from "@/lib/types";

interface Props {
  regionKey: string;
  regionLabel: string;
  categoryKey: FitnessCategoryKey;
  homeA: LatLng;
  homeALabel: string;
  monthlyFee: number;
  months: number;
  initialFriendLabel?: string;
  initialFriendCoord?: LatLng;
  autoRunOnMount?: boolean;
}

const FRIEND_PRESETS_BY_REGION: Record<
  string,
  { label: string; coord: LatLng }[]
> = {
  "seoul-seodaemun": [
    { label: "이대역 2번 출구", coord: { lat: 37.5568, lng: 126.946 } },
    { label: "연희동 사거리", coord: { lat: 37.5665, lng: 126.93 } },
    { label: "홍대입구역 8번 출구", coord: { lat: 37.5572, lng: 126.9255 } },
  ],
  "seoul-gwanak": [
    { label: "봉천역 4번 출구", coord: { lat: 37.4824, lng: 126.9417 } },
    { label: "낙성대역 1번 출구", coord: { lat: 37.4769, lng: 126.9636 } },
  ],
  "seoul-gangnam": [
    { label: "역삼역 3번 출구", coord: { lat: 37.5006, lng: 127.0365 } },
    { label: "신논현역 6번 출구", coord: { lat: 37.5045, lng: 127.025 } },
  ],
};

export function HealthMatePanel({
  regionKey,
  regionLabel,
  categoryKey,
  homeA,
  homeALabel,
  monthlyFee,
  months,
  initialFriendLabel,
  initialFriendCoord,
  autoRunOnMount = false,
}: Props) {
  const [friendQuery, setFriendQuery] = useState<string>(
    initialFriendLabel ?? ""
  );
  const [friendCoord, setFriendCoord] = useState<LatLng | null>(
    initialFriendCoord ?? null
  );
  const [friendLabel, setFriendLabel] = useState<string>(
    initialFriendLabel ?? ""
  );
  const [loading, setLoading] = useState<boolean>(false);
  const [slowLoading, setSlowLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [emptyMsg, setEmptyMsg] = useState<string | null>(null);
  const [result, setResult] = useState<MateMatchResponse | null>(null);
  const [copiedInvite, setCopiedInvite] = useState<boolean>(false);
  const autoRanRef = useRef<boolean>(false);

  const presets = FRIEND_PRESETS_BY_REGION[regionKey] ?? [
    {
      label: `${regionLabel} 인접 역`,
      coord: { lat: homeA.lat - 0.0055, lng: homeA.lng + 0.0062 },
    },
    {
      label: `${regionLabel} 건너편 생활권`,
      coord: { lat: homeA.lat + 0.0048, lng: homeA.lng - 0.0052 },
    },
  ];

  const runMateMatch = useCallback(
    async (targetCoord: LatLng, targetLabel: string) => {
      setLoading(true);
      setSlowLoading(false);
      setErrorMsg(null);
      setEmptyMsg(null);

      const slowTimer = setTimeout(() => setSlowLoading(true), 2500);
      try {
        const res = await fetch("/api/mate-match", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            regionKey,
            categoryKey,
            homeA,
            homeALabel,
            homeB: targetCoord,
            homeBLabel: targetLabel,
            monthlyFee,
            months,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setErrorMsg(
            data?.error ||
              "2인 공평 헬스장 계산에 실패했습니다. 잠시 후 다시 시도해 주세요."
          );
          return;
        }
        if (!data?.matches?.length) {
          setEmptyMsg("비교할 수 있는 권역 헬스장 후보가 없습니다.");
          return;
        }
        setResult(data as MateMatchResponse);
      } catch {
        setErrorMsg(
          "네트워크 연결이 불안정해 2인 경로를 계산하지 못했습니다."
        );
      } finally {
        clearTimeout(slowTimer);
        setLoading(false);
        setSlowLoading(false);
      }
    },
    [regionKey, categoryKey, homeA, homeALabel, monthlyFee, months]
  );

  useEffect(() => {
    if (
      autoRunOnMount &&
      !autoRanRef.current &&
      initialFriendCoord &&
      initialFriendLabel
    ) {
      autoRanRef.current = true;
      runMateMatch(initialFriendCoord, initialFriendLabel);
    }
  }, [autoRunOnMount, initialFriendCoord, initialFriendLabel, runMateMatch]);

  const handleSearchFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = friendQuery.trim();
    if (!q) return;

    setLoading(true);
    setSlowLoading(false);
    setErrorMsg(null);
    setEmptyMsg(null);

    const slowTimer = setTimeout(() => setSlowLoading(true), 2500);
    try {
      const res = await fetch("/api/resolve-location", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: q }),
      });
      const data = await res.json();
      if (!res.ok || !data?.origin) {
        setErrorMsg(
          data?.error ||
            `'${q}' 위치를 찾지 못했습니다. 동네 이름이나 지하철역으로 다시 입력해 주세요.`
        );
        return;
      }
      const loc = data as ResolvedLocationResult;
      setFriendCoord(loc.origin);
      setFriendLabel(loc.originLabel);
      clearTimeout(slowTimer);
      await runMateMatch(loc.origin, loc.originLabel);
      return;
    } catch {
      setErrorMsg("친구 위치 검색 중 오류가 발생했습니다.");
    } finally {
      clearTimeout(slowTimer);
      setLoading(false);
      setSlowLoading(false);
    }
  };

  const handleCopyInviteLink = async () => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams({
      mate: "1",
      lat: homeA.lat.toFixed(5),
      lng: homeA.lng.toFixed(5),
      ol: homeALabel,
      rk: regionKey,
      cat: categoryKey,
      fee: String(monthlyFee),
      m: String(months),
    });
    if (friendCoord && friendLabel) {
      params.set("blat", friendCoord.lat.toFixed(5));
      params.set("blng", friendCoord.lng.toFixed(5));
      params.set("bl", friendLabel);
    }
    const url = `${window.location.origin}/?${params.toString()}#health-mate`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 2400);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <section
      id="health-mate"
      aria-label="헬스 메이트 2인 공평 헬스장 찾기"
      className="scroll-mt-20 bg-[#13161d] border border-white/[0.08] rounded-[28px] p-5 sm:p-7 space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-white/[0.07]">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2ee59d]">
            <Users className="w-3.5 h-3.5" />
            <span>같이 다닐 친구가 있다면 · 2인 공평 헬스장 매칭</span>
          </div>
          <h3 className="text-lg sm:text-xl font-bold tracking-tight text-[#f5f7fa]">
            &ldquo;같이 다니자!&rdquo; 했다가 한 명만 유령회원 되는 걸 막습니다
          </h3>
          <p className="text-xs sm:text-sm text-[#9aa3b2] leading-relaxed">
            내 집(<strong className="text-[#e6ebf2]">{homeALabel}</strong>)과
            친구 집을 함께 넣으면, GenRank AI 추천 후보 중{" "}
            <strong className="text-[#f5f7fa]">
              두 사람 모두 끝까지 살아남는 가장 공평한 지점
            </strong>
            을 찾아드립니다.
          </p>
        </div>

        <button
          type="button"
          onClick={handleCopyInviteLink}
          className="px-3.5 py-2 rounded-full bg-white/[0.06] border border-white/[0.1] hover:bg-white/[0.12] text-xs font-semibold text-[#f5f7fa] inline-flex items-center gap-1.5 shrink-0 self-start cursor-pointer"
        >
          {copiedInvite ? (
            <>
              <Check className="w-3.5 h-3.5 text-[#2ee59d]" />
              친구 초대 링크 복사됨
            </>
          ) : (
            <>
              <Link2 className="w-3.5 h-3.5 text-[#2ee59d]" />
              친구 초대 링크 복사
            </>
          )}
        </button>
      </div>

      {/* 친구 집 입력 폼 + 빠른 예시 */}
      <div className="space-y-2.5">
        <form
          onSubmit={handleSearchFriend}
          className="flex items-center gap-2 bg-[#0b0d11] border border-white/[0.12] focus-within:border-[#2ee59d]/60 rounded-full p-1.5 pl-4 transition-colors"
        >
          <Search className="w-4 h-4 text-[#646e80] shrink-0" />
          <input
            type="text"
            value={friendQuery}
            onChange={(e) => setFriendQuery(e.target.value)}
            placeholder="친구 집 주소나 지하철역 입력 (예: 이대역, 연희동, 봉천역)"
            className="flex-1 bg-transparent text-xs sm:text-sm text-[#f5f7fa] placeholder:text-[#646e80] focus:outline-none py-2"
          />
          <button
            type="submit"
            disabled={loading || !friendQuery.trim()}
            className="px-4 py-2 rounded-full bg-[#2ee59d] text-[#0b0d11] text-xs font-bold hover:brightness-110 disabled:opacity-40 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            {loading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            2인 공평 매칭
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="text-[#646e80] mr-1">빠른 예시:</span>
          {presets.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => {
                setFriendQuery(p.label);
                setFriendCoord(p.coord);
                setFriendLabel(p.label);
                runMateMatch(p.coord, p.label);
              }}
              className="px-3 py-1 rounded-full bg-white/[0.04] border border-white/[0.08] text-[#cfd6e3] hover:text-white hover:border-white/20 cursor-pointer"
            >
              친구: {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* 로딩 / 지연 / 빈 결과 / 오류 상태 UI */}
      {loading && (
        <ApiStateNotice
          kind={slowLoading ? "slow" : "loading"}
          title={
            slowLoading
              ? "두 사람의 실제 보행 경로와 고도를 계산하는 데 시간이 조금 더 걸리고 있습니다..."
              : "나와 친구 두 사람의 도보 경로·언덕 경사를 동시에 계산 중입니다..."
          }
          detail="TMAP 보행자 경로와 Open-Meteo 30m 지형 고도를 합산해 공평 생존 점수를 매기고 있습니다."
        />
      )}

      {errorMsg && !loading && (
        <ApiStateNotice
          kind="error"
          title={errorMsg}
          detail="입력한 동네 이름이나 네트워크 상태를 확인한 뒤 다시 시도해 주세요."
          onRetry={
            friendCoord && friendLabel
              ? () => runMateMatch(friendCoord, friendLabel)
              : undefined
          }
        />
      )}

      {emptyMsg && !loading && (
        <ApiStateNotice kind="empty" title={emptyMsg} />
      )}

      {/* 2인 매칭 결과 */}
      {result && !loading && (
        <div className="space-y-4 pt-1">
          {/* 최우선 공평 추천 vs AI 1위 비교 요약 */}
          <div className="rounded-2xl bg-[#0b0d11] border border-[#2ee59d]/30 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="px-2.5 py-0.5 rounded-full bg-[#2ee59d]/15 text-[#2ee59d] font-bold">
                    2인 공평 생존 1위 · AI #{result.fairestMatch.gym.rank}
                  </span>
                  <span className="text-[#9aa3b2] tabular-nums">
                    공평 점수 {result.fairestMatch.fairnessScore}점 · 격차{" "}
                    {result.fairestMatch.survivalGapPct}%p
                  </span>
                </div>
                <h4 className="text-lg font-bold text-[#f5f7fa]">
                  {result.fairestMatch.gym.name}
                </h4>
                {result.aiTopMatch.gym.id !== result.fairestMatch.gym.id && (
                  <p className="text-xs text-[#9aa3b2]">
                    AI 1위({result.aiTopMatch.gym.name})는 두 사람 생존 격차가{" "}
                    <strong className="text-[#ff8b73]">
                      {result.aiTopMatch.survivalGapPct}%p
                    </strong>
                    지만, 이곳은 둘 다 살아남아 2인 합산 기부금을{" "}
                    <strong className="text-[#2ee59d]">
                      {Math.max(
                        0,
                        result.aiTopMatch.combinedDonatedCost -
                          result.fairestMatch.combinedDonatedCost
                      ).toLocaleString()}
                      원
                    </strong>{" "}
                    줄입니다.
                  </p>
                )}
              </div>
              <a
                href={result.fairestMatch.genrankEntityUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#cfd6e3] hover:text-[#2ee59d]"
              >
                GenRank 지점
                <ArrowUpRight className="w-3.5 h-3.5" />
              </a>
            </div>

            {/* 나 vs 친구 나란히 결과 */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                {
                  who: `나 (${result.homeALabel})`,
                  sim: result.fairestMatch.personA,
                },
                {
                  who: `친구 (${result.homeBLabel})`,
                  sim: result.fairestMatch.personB,
                },
              ].map((p) => {
                const st = getGhostStageByHp(p.sim.willpowerEnd);
                return (
                  <div
                    key={p.who}
                    className="rounded-xl bg-[#13161d] border border-white/[0.06] p-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="text-[11px] font-medium text-[#9aa3b2] truncate">
                        {p.who}
                      </div>
                      <div className="flex items-baseline gap-2">
                        <span
                          className="text-lg font-bold tabular-nums"
                          style={{ color: st.accent }}
                        >
                          생존 {p.sim.survivalRatePct}%
                        </span>
                        <span className="text-[11px] text-[#646e80]">
                          {st.shortTitle}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#9aa3b2]">
                        도보 {p.sim.route.distanceM}m ({p.sim.route.durationMin}
                        분) · 오르막 +{p.sim.route.elevationGainM}m
                      </div>
                    </div>
                    <img
                      src={st.imageSrc}
                      alt={st.shortTitle}
                      className="w-11 h-11 object-contain shrink-0"
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* 나머지 2인 공평 후보 표 */}
          <div className="divide-y divide-white/[0.05] rounded-2xl border border-white/[0.07] overflow-hidden bg-[#0b0d11]">
            {result.matches.slice(0, 4).map((m, idx) => (
              <div
                key={m.gym.id}
                className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`font-bold tabular-nums ${
                      idx === 0 ? "text-[#2ee59d]" : "text-[#646e80]"
                    }`}
                  >
                    공평 #{idx + 1}
                  </span>
                  <span className="font-semibold text-[#f5f7fa] truncate">
                    {m.gym.name}
                  </span>
                  <span className="text-[11px] text-[#646e80]">
                    (AI #{m.gym.rank})
                  </span>
                </div>
                <div className="flex items-center gap-3 text-[11px] tabular-nums">
                  <span className="text-[#cfd6e3]">
                    나 {m.personA.survivalRatePct}% · 친구{" "}
                    {m.personB.survivalRatePct}%
                  </span>
                  <a
                    href={m.genrankEntityUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#9aa3b2] hover:text-[#2ee59d] inline-flex items-center gap-0.5"
                  >
                    GenRank
                    <ArrowUpRight className="w-3 h-3" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
