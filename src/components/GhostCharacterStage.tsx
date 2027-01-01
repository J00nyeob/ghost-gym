"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { GhostSimulationResult } from "@/lib/types";
import { GHOST_STAGES, getGhostStageByHp } from "@/lib/ghost-stages";
import type { ActiveRunnerPoint } from "@/components/GymRouteMap";

interface Props {
  result: GhostSimulationResult;
  originLabel: string;
  onActivePointChange?: (pt: ActiveRunnerPoint) => void;
  onWalkProgress?: (progress: number) => void;
  onWalkComplete?: () => void;
}

export function GhostCharacterStage({
  result,
  originLabel,
  onActivePointChange,
  onWalkProgress,
  onWalkComplete,
}: Props) {
  const [progress, setProgress] = useState(0);
  const [playing, setPlaying] = useState(true);
  const completedRef = useRef(false);

  useEffect(() => {
    setProgress(0);
    setPlaying(true);
    completedRef.current = false;
  }, [result.gym.id, result.route.distanceM]);

  useEffect(() => {
    if (!playing) return;
    let rafId = 0;
    let last = performance.now();
    // 0.7배속 완만한 도보 속도 (3400ms / 0.7 ≈ 4860ms)
    const durationMs = 4860;

    const tick = (now: number) => {
      const dt = Math.max(0, now - last);
      last = now;
      setProgress((prev) => {
        const next = Math.min(1, Math.max(0, prev + dt / durationMs));
        if (next >= 1) {
          setPlaying(false);
          return 1;
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [playing]);

  const { pathD, areaD, charPos, minElev, maxElev } = useMemo(() => {
    const pts = result.route.profile;
    const width = 620;
    const height = 168;
    const padX = 18;
    const padTop = 24;
    const padBottom = 26;

    if (!pts.length) {
      return {
        pathD: `M${padX},${height - padBottom} L${width - padX},${height - padBottom}`,
        areaD: "",
        charPos: {
          x: padX,
          y: height - padBottom,
          grade: 0,
          elev: 30,
          dist: 0,
          lat: result.gym.coord.lat,
          lng: result.gym.coord.lng,
        },
        minElev: 30,
        maxElev: 40,
      };
    }

    const elevs = pts.map((p) => p.elevationM);
    const minE = Math.min(...elevs) - 3;
    const maxE = Math.max(...elevs) + 5;
    const spanE = Math.max(8, maxE - minE);
    const totalDist = Math.max(1, pts[pts.length - 1].distanceM);

    const coords = pts.map((p, idx) => {
      const ratio =
        totalDist > 1
          ? p.distanceM / totalDist
          : idx / Math.max(1, pts.length - 1);
      const x = padX + ratio * (width - padX * 2);
      const normY = (p.elevationM - minE) / spanE;
      const y = height - padBottom - normY * (height - padTop - padBottom);
      return {
        x,
        y,
        grade: p.gradePct,
        elev: p.elevationM,
        dist: p.distanceM,
        lat: p.lat,
        lng: p.lng,
      };
    });

    const d = coords
      .map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
      .join(" ");
    const area = `${d} L${coords[coords.length - 1].x.toFixed(1)},${height - padBottom} L${coords[0].x.toFixed(1)},${height - padBottom} Z`;

    const safeProgress = Number.isFinite(progress)
      ? Math.min(1, Math.max(0, progress))
      : 0;
    const exactIdx = safeProgress * (coords.length - 1);
    const i0 = Math.max(0, Math.min(coords.length - 1, Math.floor(exactIdx)));
    const i1 = Math.max(0, Math.min(coords.length - 1, i0 + 1));
    const t = Math.max(0, Math.min(1, exactIdx - i0));
    const c0 = coords[i0] ?? coords[0];
    const c1 = coords[i1] ?? c0;

    return {
      pathD: d,
      areaD: area,
      charPos: {
        x: c0.x + (c1.x - c0.x) * t,
        y: c0.y + (c1.y - c0.y) * t,
        grade: Math.round((c0.grade + (c1.grade - c0.grade) * t) * 10) / 10,
        elev: Math.round((c0.elev + (c1.elev - c0.elev) * t) * 10) / 10,
        dist: Math.round(c0.dist + (c1.dist - c0.dist) * t),
        lat: c0.lat + (c1.lat - c0.lat) * t,
        lng: c0.lng + (c1.lng - c0.lng) * t,
      },
      minElev: Math.round(minE + 3),
      maxElev: Math.round(maxE - 5),
    };
  }, [result.route.profile, result.gym.coord.lat, result.gym.coord.lng, progress]);

  const safeProgress = Number.isFinite(progress)
    ? Math.min(1, Math.max(0, progress))
    : 0;
  const currentHp = Math.round(
    result.willpowerStart -
      (result.willpowerStart - result.willpowerEnd) * safeProgress
  );
  const stage = getGhostStageByHp(currentHp);
  const lineAccent = stage.accent;

  useEffect(() => {
    onWalkProgress?.(safeProgress);
    if (safeProgress >= 0.96 && !completedRef.current) {
      completedRef.current = true;
      onWalkComplete?.();
    }
  }, [safeProgress, onWalkProgress, onWalkComplete]);

  useEffect(() => {
    if (!onActivePointChange) return;
    onActivePointChange({
      lat: charPos.lat,
      lng: charPos.lng,
      hp: currentHp,
      gradePct: charPos.grade,
      progress: safeProgress,
    });
  }, [
    charPos.lat,
    charPos.lng,
    charPos.grade,
    currentHp,
    safeProgress,
    onActivePointChange,
  ]);

  return (
    <div className="bg-[#13161d] border border-white/[0.07] rounded-[28px] p-5 sm:p-6">
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
        {/* 좌측 4칸: 투명 배경 5단계 블렌더 3D 유령 클로즈업 */}
        <div className="md:col-span-4 flex flex-col items-center">
          <div className="relative w-52 h-52 sm:w-56 sm:h-56 flex items-center justify-center">
            {/* 은은한 상태별 배경 오라 (네모 박스 없이 공간에 떠 있는 느낌) */}
            <div
              className="absolute inset-4 rounded-full blur-3xl transition-colors duration-500"
              style={{ backgroundColor: stage.glow }}
            />

            {GHOST_STAGES.map((s) => {
              const active = s.level === stage.level;
              return (
                <img
                  key={s.level}
                  src={s.imageSrc}
                  alt={s.shortTitle}
                  className={`absolute inset-0 w-full h-full object-contain transition-all duration-400 ${
                    active
                      ? "opacity-100 scale-100 animate-gentle-float"
                      : "opacity-0 scale-95 pointer-events-none"
                  }`}
                />
              );
            })}
          </div>

          <div className="mt-2.5 flex flex-col items-center text-center w-full">
            <span
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold"
              style={{
                backgroundColor: `${stage.accent}1a`,
                color: stage.accent,
              }}
            >
              {stage.shortTitle}
            </span>
            <div
              className="mt-3 w-full max-w-[280px] rounded-2xl bg-[#0b0d11]/90 border px-4 py-2.5 shadow-[0_8px_24px_rgba(0,0,0,0.35)] transition-colors duration-300"
              style={{
                borderColor: `${stage.accent}38`,
              }}
            >
              <p className="text-sm sm:text-[15px] font-bold tracking-tight text-[#f5f7fa] leading-snug break-keep">
                “{stage.caption}”
              </p>
            </div>
          </div>
        </div>

        {/* 우측 8칸: 4대 텔레메트리 + 고도 단면 스크러버 */}
        <div className="md:col-span-8 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="bg-[#0b0d11]/75 border border-white/[0.06] rounded-2xl p-3">
              <div className="text-[11px] text-[#646e80]">이동 거리</div>
              <div className="mt-0.5 text-lg font-bold tabular-nums">
                {charPos.dist}
                <span className="text-[11px] font-normal text-[#646e80] ml-0.5">
                  /{result.route.distanceM}m
                </span>
              </div>
            </div>
            <div className="bg-[#0b0d11]/75 border border-white/[0.06] rounded-2xl p-3">
              <div className="text-[11px] text-[#646e80]">누적 오르막</div>
              <div className="mt-0.5 text-lg font-bold tabular-nums">
                +{result.route.elevationGainM}
                <span className="text-[11px] font-normal text-[#646e80] ml-0.5">m</span>
              </div>
            </div>
            <div className="bg-[#0b0d11]/75 border border-white/[0.06] rounded-2xl p-3">
              <div className="text-[11px] text-[#646e80]">최대 경사</div>
              <div className="mt-0.5 text-lg font-bold tabular-nums">
                {result.route.maxGradePct}
                <span className="text-[11px] font-normal text-[#646e80] ml-0.5">%</span>
              </div>
            </div>
            <div className="bg-[#0b0d11]/75 border border-white/[0.06] rounded-2xl p-3">
              <div className="text-[11px] text-[#646e80]">남은 의지력</div>
              <div
                className="mt-0.5 text-lg font-bold tabular-nums"
                style={{ color: stage.accent }}
              >
                {currentHp}
                <span className="text-[11px] font-normal text-[#646e80] ml-0.5">/100</span>
              </div>
            </div>
          </div>

          <div className="h-1.5 w-full bg-white/[0.06] rounded-full overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-150"
              style={{
                width: `${currentHp}%`,
                backgroundColor: stage.accent,
              }}
            />
          </div>

          <div className="bg-[#0b0d11] border border-white/[0.06] rounded-2xl p-4">
            <div className="flex items-center justify-between text-[11px] text-[#9aa3b2] mb-1">
              <span className="truncate">{originLabel} 출발</span>
              <span className="font-semibold text-[#f5f7fa] truncate">
                {result.gym.rank > 0 ? `AI #${result.gym.rank}` : "내 헬스장"} · {result.gym.name}
              </span>
            </div>

            <svg
              viewBox="0 0 620 168"
              className="w-full h-36 sm:h-40 overflow-visible"
              role="img"
              aria-label={`${result.gym.name} 도보 고도 단면`}
            >
              <defs>
                <linearGradient id="ghostElevFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={lineAccent} stopOpacity="0.24" />
                  <stop offset="100%" stopColor={lineAccent} stopOpacity="0.01" />
                </linearGradient>
              </defs>

              <line
                x1="18"
                y1="58"
                x2="602"
                y2="58"
                stroke="rgba(255,255,255,0.05)"
                strokeDasharray="3 5"
              />
              <line
                x1="18"
                y1="100"
                x2="602"
                y2="100"
                stroke="rgba(255,255,255,0.05)"
                strokeDasharray="3 5"
              />
              <line
                x1="18"
                y1="142"
                x2="602"
                y2="142"
                stroke="rgba(255,255,255,0.09)"
              />

              <path d={areaD} fill="url(#ghostElevFill)" />
              <path
                d={pathD}
                fill="none"
                stroke={lineAccent}
                strokeWidth="2.8"
                strokeLinejoin="round"
                strokeLinecap="round"
              />

              <line
                x1={charPos.x}
                y1={charPos.y}
                x2={charPos.x}
                y2="142"
                stroke={stage.accent}
                strokeOpacity="0.45"
                strokeDasharray="2 3"
              />
              <circle
                cx={charPos.x}
                cy={charPos.y}
                r="10"
                fill={stage.accent}
                fillOpacity="0.24"
              />
              <circle
                cx={charPos.x}
                cy={charPos.y}
                r="5"
                fill={stage.accent}
                stroke="#0b0d11"
                strokeWidth="2"
              />

              <text x="18" y="160" fontSize="10.5" fill="#646e80">
                출발 {minElev}m
              </text>
              <text
                x="602"
                y="160"
                fontSize="10.5"
                fill="#9aa3b2"
                fontWeight="600"
                textAnchor="end"
              >
                도보 {result.route.durationMin}분 · 최고 {maxElev}m
              </text>
            </svg>

            <div className="mt-2 flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  if (progress >= 0.99) setProgress(0);
                  setPlaying((p) => !p);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#f5f7fa] text-[#0b0d11] rounded-full hover:bg-white transition-colors cursor-pointer"
              >
                {playing ? (
                  <Pause className="w-3.5 h-3.5" />
                ) : (
                  <Play className="w-3.5 h-3.5" />
                )}
                {playing ? "일시정지" : progress >= 0.99 ? "다시 걷기" : "재생"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setProgress(0);
                  setPlaying(true);
                }}
                className="p-1.5 text-[#646e80] hover:text-[#f5f7fa] transition-colors cursor-pointer"
                title="처음부터"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(safeProgress * 100)}
                onChange={(e) => {
                  setPlaying(false);
                  setProgress(Number(e.target.value) / 100);
                }}
                aria-label="도보 구간 탐색"
                className="flex-1 lifestyle-slider"
              />
              <span className="text-[11px] tabular-nums text-[#9aa3b2] min-w-[82px] text-right">
                {charPos.elev}m · {charPos.grade > 0 ? `+${charPos.grade}%` : `${charPos.grade}%`}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
