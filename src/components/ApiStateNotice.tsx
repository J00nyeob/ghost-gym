"use client";

import { AlertCircle, Clock, Inbox, Loader2, RefreshCw } from "lucide-react";

export type ApiNoticeKind = "loading" | "slow" | "empty" | "error";

interface Props {
  kind: ApiNoticeKind;
  title: string;
  detail?: string;
  onRetry?: () => void;
  retryLabel?: string;
}

export function ApiStateNotice({
  kind,
  title,
  detail,
  onRetry,
  retryLabel = "다시 시도",
}: Props) {
  if (kind === "loading" || kind === "slow") {
    const isSlow = kind === "slow";
    return (
      <div
        role="status"
        aria-live="polite"
        className={`px-4 py-3.5 rounded-2xl border text-xs flex items-start sm:items-center justify-between gap-3 ${
          isSlow
            ? "bg-[#f5b041]/10 border-[#f5b041]/25 text-[#fde6b7]"
            : "bg-white/[0.04] border-white/[0.09] text-[#cfd6e3]"
        }`}
      >
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          {isSlow ? (
            <Clock className="w-4 h-4 shrink-0 text-[#f5b041] mt-0.5 sm:mt-0" />
          ) : (
            <Loader2 className="w-4 h-4 shrink-0 animate-spin text-[#2ee59d] mt-0.5 sm:mt-0" />
          )}
          <div className="space-y-0.5">
            <div className="font-semibold">{title}</div>
            {detail && <div className="text-[11px] opacity-80">{detail}</div>}
          </div>
        </div>
      </div>
    );
  }

  if (kind === "empty") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="px-4 py-4 rounded-2xl bg-[#0b0d11] border border-dashed border-white/[0.12] text-xs text-[#9aa3b2] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      >
        <div className="flex items-start gap-2.5">
          <Inbox className="w-4 h-4 shrink-0 text-[#646e80] mt-0.5" />
          <div className="space-y-0.5">
            <div className="font-semibold text-[#e6ebf2]">{title}</div>
            {detail && <div className="text-[11px] text-[#9aa3b2]">{detail}</div>}
          </div>
        </div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="px-3.5 py-1.5 rounded-full bg-white/[0.07] hover:bg-white/[0.12] text-white font-semibold text-[11px] inline-flex items-center gap-1.5 self-start sm:self-auto shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            {retryLabel}
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="px-4 py-3.5 rounded-2xl bg-[#ff5a36]/10 border border-[#ff5a36]/30 text-xs text-[#ffd2c7] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle className="w-4 h-4 shrink-0 text-[#ff5a36] mt-0.5" />
        <div className="space-y-0.5">
          <div className="font-semibold text-white">{title}</div>
          {detail && <div className="text-[11px] text-[#ffb6a6]">{detail}</div>}
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="px-3.5 py-1.5 rounded-full bg-[#ff5a36] text-white font-bold text-[11px] hover:brightness-110 inline-flex items-center gap-1.5 self-start sm:self-auto shrink-0 cursor-pointer"
        >
          <RefreshCw className="w-3 h-3" />
          {retryLabel}
        </button>
      )}
    </div>
  );
}
