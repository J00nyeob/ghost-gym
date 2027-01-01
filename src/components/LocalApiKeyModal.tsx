"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Map,
  Sparkles,
  X,
} from "lucide-react";

interface Props {
  onKeySaved: (naverSaved?: boolean) => void;
}

export function LocalApiKeyModal({ onKeySaved }: Props) {
  const [open, setOpen] = useState(false);
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  const [hasNaverKey, setHasNaverKey] = useState(false);
  const [hasNaverSecret, setHasNaverSecret] = useState(false);
  const [hasGeminiKey, setHasGeminiKey] = useState(false);
  const [masked, setMasked] = useState<string | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [naverId, setNaverId] = useState("");
  const [naverSecret, setNaverSecret] = useState("");
  const [geminiKey, setGeminiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/local-key")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setHasKey(Boolean(data.hasKey));
        setHasNaverKey(Boolean(data.hasNaverMapKey));
        setHasNaverSecret(Boolean(data.hasNaverDirectionsSecret));
        setHasGeminiKey(Boolean(data.hasGeminiKey));
        setMasked(data.masked ?? null);
        if (!data.hasKey) setOpen(true);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiKey.trim() && !naverId.trim() && !naverSecret.trim() && !geminiKey.trim()) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/local-key", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          apiKey: apiKey.trim() || undefined,
          naverMapClientId: naverId.trim() || undefined,
          naverMapClientSecret: naverSecret.trim() || undefined,
          geminiApiKey: geminiKey.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ ok: false, text: data.error || "저장에 실패했습니다." });
        return;
      }
      if (apiKey.trim()) {
        setHasKey(true);
        setMasked(data.masked);
        setApiKey("");
      }
      if (naverId.trim()) {
        setHasNaverKey(true);
        setNaverId("");
      }
      if (naverSecret.trim()) {
        setHasNaverSecret(true);
        setNaverSecret("");
      }
      if (geminiKey.trim()) {
        setHasGeminiKey(true);
        setGeminiKey("");
      }
      setFeedback({ ok: Boolean(data.verified), text: data.message });
      onKeySaved(Boolean(data.naverSaved));
    } catch {
      setFeedback({ ok: false, text: "서버 통신 오류가 발생했습니다." });
    } finally {
      setSaving(false);
    }
  };

  if (hasKey === null) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium rounded-full border cursor-pointer transition-colors ${
          hasKey
            ? "bg-white/[0.04] text-[#cfd6e3] border-white/[0.1] hover:bg-white/[0.08]"
            : "bg-[#ff5a36] text-white border-[#ff5a36]"
        }`}
      >
        <KeyRound className="w-3 h-3 text-[#2ee59d]" />
        {hasKey ? "API 설정" : "API 키 연결"}
      </button>

      {open && (
        <div className="fixed inset-0 z-[1000] bg-black/70 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#13161d] border border-white/[0.1] rounded-3xl shadow-2xl p-6 text-[#f5f7fa]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] text-[#2ee59d] font-medium">
                  Local Dev · .env.local
                </div>
                <h3 className="mt-0.5 text-lg font-bold tracking-tight">
                  API 연동 설정
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-full text-[#9aa3b2] hover:text-white hover:bg-white/[0.06] cursor-pointer"
                aria-label="닫기"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="mt-5 space-y-4">
              <div>
                <label className="flex items-center justify-between text-xs font-medium mb-1.5">
                  <span>GenRank API v2 Key</span>
                  {hasKey && (
                    <span className="text-[11px] text-[#2ee59d]">
                      연결됨 ({masked})
                    </span>
                  )}
                </label>
                <div className="relative">
                  <input
                    type={showKey ? "text" : "password"}
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder={hasKey ? "변경할 때만 입력" : "grk_..."}
                    className="w-full pr-10 pl-3.5 py-2.5 text-xs bg-[#0b0d11] border border-white/[0.09] rounded-xl text-white placeholder:text-[#5b6475] focus:outline-none focus:border-white/30"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((s) => !s)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#646e80] hover:text-white cursor-pointer"
                  >
                    {showKey ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label className="flex items-center justify-between text-xs font-medium mb-1.5">
                  <span className="inline-flex items-center gap-1.5">
                    <Map className="w-3.5 h-3.5 text-[#9aa3b2]" />
                    네이버 지도 Client ID (선택)
                  </span>
                  {hasNaverKey && (
                    <span className="text-[11px] text-[#2ee59d]">설정됨</span>
                  )}
                </label>
                <input
                  type="text"
                  value={naverId}
                  onChange={(e) => setNaverId(e.target.value)}
                  placeholder="NCP Maps Client ID"
                  className="w-full px-3.5 py-2.5 text-xs bg-[#0b0d11] border border-white/[0.09] rounded-xl text-white placeholder:text-[#5b6475] focus:outline-none focus:border-white/30"
                />
                <p className="mt-1 text-[11px] text-[#646e80]">
                  NCP Web 서비스 URL에 <code className="text-[#cfd6e3]">http://127.0.0.1:3001</code> 등록 필요
                </p>
              </div>

              <div>
                <label className="flex items-center justify-between text-xs font-medium mb-1.5">
                  <span className="inline-flex items-center gap-1.5">
                    <Map className="w-3.5 h-3.5 text-[#9aa3b2]" />
                    네이버 길찾기 Secret (선택 · Directions 5)
                  </span>
                  {hasNaverSecret && (
                    <span className="text-[11px] text-[#2ee59d]">설정됨</span>
                  )}
                </label>
                <input
                  type="password"
                  value={naverSecret}
                  onChange={(e) => setNaverSecret(e.target.value)}
                  placeholder="NCP Client Secret (미입력 시 OSRM 도보 경로 자동 사용)"
                  className="w-full px-3.5 py-2.5 text-xs bg-[#0b0d11] border border-white/[0.09] rounded-xl text-white placeholder:text-[#5b6475] focus:outline-none focus:border-white/30"
                />
              </div>

              <div>
                <label className="flex items-center justify-between text-xs font-medium mb-1.5">
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#9aa3b2]" />
                    Gemini API Key (선택 · 자연어 위치 해석 강화)
                  </span>
                  {hasGeminiKey && (
                    <span className="text-[11px] text-[#2ee59d]">설정됨</span>
                  )}
                </label>
                <input
                  type="password"
                  value={geminiKey}
                  onChange={(e) => setGeminiKey(e.target.value)}
                  placeholder="AIza... (미입력 시 내장 스마트 지오코더로 동작)"
                  className="w-full px-3.5 py-2.5 text-xs bg-[#0b0d11] border border-white/[0.09] rounded-xl text-white placeholder:text-[#5b6475] focus:outline-none focus:border-white/30"
                />
              </div>

              {feedback && (
                <div
                  className={`p-3 rounded-xl text-xs flex items-start gap-2 ${
                    feedback.ok
                      ? "bg-[#2ee59d]/10 text-[#2ee59d] border border-[#2ee59d]/25"
                      : "bg-[#ff5a36]/10 text-[#ff886d] border border-[#ff5a36]/25"
                  }`}
                >
                  {feedback.ok && <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />}
                  <span>{feedback.text}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-[#9aa3b2] hover:text-white cursor-pointer"
                >
                  닫기
                </button>
                <button
                  type="submit"
                  disabled={saving || (!apiKey.trim() && !naverId.trim() && !naverSecret.trim() && !geminiKey.trim())}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#f5f7fa] text-[#0b0d11] rounded-full hover:bg-white disabled:opacity-35 cursor-pointer"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  저장 & 적용
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
