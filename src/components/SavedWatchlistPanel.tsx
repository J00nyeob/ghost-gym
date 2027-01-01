"use client";

import {
  ArrowUpRight,
  Bookmark,
  CalendarPlus,
  RefreshCw,
  Scale,
  Trash2,
  X,
} from "lucide-react";
import { downloadGhostReminderIcs } from "@/lib/calendar-ics";
import { GenRankStatusResponse, SavedWatchlistItem } from "@/lib/types";

interface Props {
  items: SavedWatchlistItem[];
  status: GenRankStatusResponse | null;
  onRemove: (id: string) => void;
  onLoadItem: (item: SavedWatchlistItem) => void;
  onComparePair?: (a: SavedWatchlistItem, b: SavedWatchlistItem) => void;
  onClose?: () => void;
  variant?: "inline" | "drawer";
}

export function SavedWatchlistPanel({
  items,
  status,
  onRemove,
  onLoadItem,
  onComparePair,
  onClose,
  variant = "inline",
}: Props) {
  const latestWeek = status?.latestWeek ?? "2026-12-27";

  const content = (
    <div className="bg-[#13161d] border border-white/[0.08] rounded-[28px] p-5 sm:p-6 space-y-5">
      <div className="flex items-start justify-between gap-3 pb-4 border-b border-white/[0.07]">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2ee59d]">
            <Bookmark className="w-3.5 h-3.5" />
            <span>내 후보 헬스장 보관함 · 매주 GenRank 변동 추적</span>
          </div>
          <h3 className="text-base sm:text-lg font-bold text-[#f5f7fa]">
            저장한 후보 {items.length}곳 (최대 6곳)
          </h3>
          <p className="text-xs text-[#9aa3b2]">
            결제 전에 후보 헬스장을 저장해 두면, 매주 월요일 새 GenRank AI 순위
            발표 시 저장 당시 측정 주와 자동 비교하고 3주차 캘린더 알림을 받을
            수 있습니다.
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="보관함 닫기"
            className="p-2 rounded-full text-[#9aa3b2] hover:text-white hover:bg-white/[0.06] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* 주간 자동 동기화 상태 바 */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 rounded-2xl bg-[#0b0d11] border border-white/[0.06] text-[11px]">
        <div className="flex items-center gap-2 text-[#cfd6e3]">
          <RefreshCw className="w-3.5 h-3.5 text-[#2ee59d] shrink-0" />
          <span>
            최신 GenRank 측정 주:{" "}
            <strong className="text-white tabular-nums">{latestWeek}</strong>
          </span>
          {status?.hasNewWeek && (
            <span className="px-2 py-0.5 rounded-full bg-[#ff5a36]/15 text-[#ff8b73] font-semibold">
              새 주간 순위 반영 가능
            </span>
          )}
        </div>
        <span className="text-[#646e80]">
          자동 갱신: {status?.nextScheduledCheckKst ?? "매주 월요일 12:00 KST"}
        </span>
      </div>

      {items.length === 0 ? (
        <div className="rounded-2xl bg-[#0b0d11] border border-dashed border-white/[0.1] p-6 text-center space-y-2">
          <div className="text-sm font-semibold text-[#cfd6e3]">
            아직 저장한 후보 헬스장이 없습니다
          </div>
          <p className="text-xs text-[#646e80] max-w-md mx-auto leading-relaxed">
            마음에 드는 헬스장을 검산한 뒤 &ldquo;보관함에 저장&rdquo;을 누르면
            브라우저에 보관되어 다음 주 순위 변동 추적·A vs B 비교·3주차
            캘린더 알림을 바로 쓸 수 있습니다.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.length >= 2 && onComparePair && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 rounded-2xl bg-[#2ee59d]/[0.06] border border-[#2ee59d]/20">
              <div className="text-xs text-[#d6f9ea]">
                저장한 최근 후보{" "}
                <strong className="text-white">{items[0].gymName}</strong> vs{" "}
                <strong className="text-white">{items[1].gymName}</strong>를
                나란히 비교할 수 있습니다.
              </div>
              <button
                type="button"
                onClick={() => onComparePair(items[0], items[1])}
                className="px-3.5 py-1.5 rounded-full bg-[#2ee59d] text-[#0b0d11] text-xs font-bold hover:brightness-110 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Scale className="w-3.5 h-3.5" />
                저장 후보 A vs B 비교
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {items.map((item) => {
              const weekChanged = item.savedWeek !== latestWeek;
              const shareUrl =
                typeof window !== "undefined"
                  ? `${window.location.origin}/?lat=${item.origin.lat.toFixed(5)}&lng=${item.origin.lng.toFixed(5)}&ol=${encodeURIComponent(item.originLabel)}&rk=${encodeURIComponent(item.regionKey)}&cat=${encodeURIComponent(item.categoryKey)}&fee=${item.monthlyFee}&m=${item.months}`
                  : "https://ghost-gym-ashy.vercel.app/";

              return (
                <div
                  key={item.id}
                  className="bg-[#0b0d11] border border-white/[0.07] rounded-2xl p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="text-[#9aa3b2]">
                            {item.gymRank > 0 ? `AI #${item.gymRank}` : "내 헬스장"}
                          </span>
                          <span className="text-white/15">·</span>
                          <span className="text-[#646e80] truncate">
                            {item.originLabel} 출발
                          </span>
                          {weekChanged && (
                            <span className="px-1.5 py-0.5 rounded bg-[#ff5a36]/15 text-[#ff8b73] font-semibold">
                              주간 업데이트
                            </span>
                          )}
                        </div>
                        <div className="text-sm font-bold text-[#f5f7fa] truncate mt-0.5">
                          {item.gymName}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemove(item.id)}
                        aria-label={`${item.gymName} 보관함에서 삭제`}
                        className="p-1.5 rounded-lg text-[#646e80] hover:text-[#ff5a36] hover:bg-white/[0.05] cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="text-xs text-[#9aa3b2]">
                      도보 {item.distanceM}m ({item.durationMin}분) · 오르막 +
                      {item.elevationGainM}m · 최대 {item.maxGradePct}%
                    </div>

                    <div className="flex items-center gap-3 text-xs tabular-nums pt-1">
                      <span className="text-[#2ee59d] font-bold">
                        생존 {item.survivalRatePct}%
                      </span>
                      <span className="text-white/15">|</span>
                      <span className="text-[#ff8b73] font-semibold">
                        {item.months}개월 기부{" "}
                        {item.donatedCost.toLocaleString()}원
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-white/[0.06]">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onLoadItem(item)}
                        className="px-3 py-1.5 rounded-full bg-white/[0.07] hover:bg-white/[0.12] text-[11px] font-semibold text-white cursor-pointer"
                      >
                        다시 검산
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadGhostReminderIcs({
                            gymName: item.gymName,
                            originLabel: item.originLabel,
                            survivalRatePct: item.survivalRatePct,
                            donatedCost: item.donatedCost,
                            shareUrl,
                          })
                        }
                        className="px-3 py-1.5 rounded-full bg-white/[0.04] border border-white/[0.09] hover:bg-white/[0.09] text-[11px] font-medium text-[#cfd6e3] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <CalendarPlus className="w-3 h-3 text-[#2ee59d]" />
                        3주차 알림(.ics)
                      </button>
                    </div>
                    <a
                      href={item.genrankEntityUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-0.5 text-[11px] text-[#9aa3b2] hover:text-white"
                    >
                      GenRank
                      <ArrowUpRight className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );

  if (variant === "drawer") {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="내 후보 헬스장 보관함"
        className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
        onClick={(e) => {
          if (e.target === e.currentTarget && onClose) onClose();
        }}
      >
        <div className="w-full max-w-3xl my-auto">{content}</div>
      </div>
    );
  }

  return content;
}
