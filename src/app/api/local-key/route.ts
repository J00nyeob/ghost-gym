import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { clearGenRankMemoryCache } from "@/lib/genrank";

const ENV_LOCAL_PATH = path.join(process.cwd(), ".env.local");

function isDevAllowed(): boolean {
  return process.env.NODE_ENV === "development";
}

function upsertEnvFile(updates: Record<string, string>) {
  let content = "";
  if (fs.existsSync(ENV_LOCAL_PATH)) {
    content = fs.readFileSync(ENV_LOCAL_PATH, "utf-8");
  }
  const lines = content ? content.split("\n") : [];
  const handled = new Set<string>();

  const nextLines = lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) return line;
    const eq = trimmed.indexOf("=");
    if (eq === -1) return line;
    const key = trimmed.slice(0, eq).trim();
    if (key in updates) {
      handled.add(key);
      return `${key}=${updates[key]}`;
    }
    return line;
  });

  for (const [key, value] of Object.entries(updates)) {
    if (!handled.has(key)) {
      nextLines.push(`${key}=${value}`);
    }
  }

  const finalText =
    nextLines.filter((l, i, arr) => !(l === "" && i === arr.length - 1)).join("\n") + "\n";
  fs.writeFileSync(ENV_LOCAL_PATH, finalText, "utf-8");
}

export async function GET() {
  if (!isDevAllowed()) {
    return NextResponse.json({ error: "Not available" }, { status: 404 });
  }
  const naverPublicKeyName = ["NEXT_PUBLIC", "NAVER_MAP_CLIENT_ID"].join("_");
  const raw = process.env.GENRANK_API_KEY?.trim() ?? "";
  const naverRaw = process.env[naverPublicKeyName]?.trim() ?? "";
  const naverSecretRaw = process.env.NAVER_MAP_CLIENT_SECRET?.trim() ?? "";
  const naverSearchIdRaw = process.env.NAVER_SEARCH_CLIENT_ID?.trim() ?? "";
  const naverSearchSecretRaw = process.env.NAVER_SEARCH_CLIENT_SECRET?.trim() ?? "";
  const kakaoRaw = process.env.KAKAO_REST_API_KEY?.trim() ?? "";
  const tmapRaw = process.env.TMAP_APP_KEY?.trim() ?? "";
  const geminiRaw = process.env.GEMINI_API_KEY?.trim() ?? "";

  return NextResponse.json({
    hasKey: Boolean(raw),
    masked: raw ? `${raw.slice(0, 7)}...${raw.slice(-4)}` : null,
    hasNaverMapKey: Boolean(naverRaw),
    hasNaverDirectionsSecret: Boolean(naverSecretRaw),
    hasNaverSearchKey: Boolean(naverSearchIdRaw && naverSearchSecretRaw),
    hasKakaoKey: Boolean(kakaoRaw),
    hasTmapKey: Boolean(tmapRaw),
    naverMapClientId: naverRaw || null,
    hasGeminiKey: Boolean(geminiRaw),
  });
}

export async function POST(req: Request) {
  if (!isDevAllowed()) {
    return NextResponse.json({ error: "Not available" }, { status: 404 });
  }

  try {
    const body = (await req.json()) as {
      apiKey?: string;
      naverMapClientId?: string;
      naverMapClientSecret?: string;
      naverSearchClientId?: string;
      naverSearchClientSecret?: string;
      kakaoRestApiKey?: string;
      tmapAppKey?: string;
      geminiApiKey?: string;
    };

    const updates: Record<string, string> = {};
    let verified = false;
    let statusCode = 0;
    let quotaRemaining: string | null = null;
    const messages: string[] = [];

    const apiKey = body.apiKey?.trim();
    if (apiKey) {
      if (apiKey.length < 8) {
        return NextResponse.json(
          { error: "유효한 GenRank API 키(grk_...)를 입력해 주세요." },
          { status: 400 }
        );
      }
      try {
        const checkRes = await fetch("https://www.genrank.com/api/v2/runs?language=ko", {
          headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
        });
        statusCode = checkRes.status;
        verified = checkRes.ok;
        quotaRemaining = checkRes.headers.get("x-quota-remaining");
      } catch {}

      updates.GENRANK_API_KEY = apiKey;
      process.env.GENRANK_API_KEY = apiKey;
      clearGenRankMemoryCache();
      messages.push(
        verified
          ? `GenRank API 연결 확인 완료${quotaRemaining ? ` (잔여 ${quotaRemaining})` : ""}`
          : `GenRank API 저장됨 (HTTP ${statusCode || "확인 필요"})`
      );
    }

    const naverMapClientId = body.naverMapClientId?.trim();
    if (naverMapClientId) {
      const naverPublicKeyName = ["NEXT_PUBLIC", "NAVER_MAP_CLIENT_ID"].join("_");
      updates[naverPublicKeyName] = naverMapClientId;
      process.env[naverPublicKeyName] = naverMapClientId;
      messages.push("네이버 지도 Client ID 저장됨");
    }

    const naverMapClientSecret = body.naverMapClientSecret?.trim();
    if (naverMapClientSecret) {
      updates.NAVER_MAP_CLIENT_SECRET = naverMapClientSecret;
      process.env.NAVER_MAP_CLIENT_SECRET = naverMapClientSecret;
      messages.push("네이버 길찾기 Secret 저장됨");
    }

    const naverSearchClientId = body.naverSearchClientId?.trim();
    if (naverSearchClientId) {
      updates.NAVER_SEARCH_CLIENT_ID = naverSearchClientId;
      process.env.NAVER_SEARCH_CLIENT_ID = naverSearchClientId;
      messages.push("네이버 지역검색 Client ID 저장됨");
    }

    const naverSearchClientSecret = body.naverSearchClientSecret?.trim();
    if (naverSearchClientSecret) {
      updates.NAVER_SEARCH_CLIENT_SECRET = naverSearchClientSecret;
      process.env.NAVER_SEARCH_CLIENT_SECRET = naverSearchClientSecret;
      messages.push("네이버 지역검색 Secret 저장됨");
    }

    const kakaoRestApiKey = body.kakaoRestApiKey?.trim();
    if (kakaoRestApiKey) {
      updates.KAKAO_REST_API_KEY = kakaoRestApiKey;
      process.env.KAKAO_REST_API_KEY = kakaoRestApiKey;
      messages.push("카카오 로컬 검색 키 저장됨");
    }

    const tmapAppKey = body.tmapAppKey?.trim();
    if (tmapAppKey) {
      updates.TMAP_APP_KEY = tmapAppKey;
      process.env.TMAP_APP_KEY = tmapAppKey;
      messages.push("TMAP POI · 보행자 경로 키 저장됨");
    }

    const geminiApiKey = body.geminiApiKey?.trim();
    if (geminiApiKey) {
      updates.GEMINI_API_KEY = geminiApiKey;
      process.env.GEMINI_API_KEY = geminiApiKey;
      messages.push("Gemini LLM 위치 판별 활성화됨");
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json(
        { error: "저장할 키를 입력해 주세요." },
        { status: 400 }
      );
    }

    upsertEnvFile(updates);

    return NextResponse.json({
      saved: true,
      verified: apiKey ? verified : true,
      naverSaved: Boolean(naverMapClientId),
      masked: apiKey
        ? `${apiKey.slice(0, 7)}...${apiKey.slice(-4)}`
        : process.env.GENRANK_API_KEY
          ? `${process.env.GENRANK_API_KEY.slice(0, 7)}...${process.env.GENRANK_API_KEY.slice(-4)}`
          : null,
      message: messages.join(" · "),
    });
  } catch (err) {
    console.error("[/api/local-key] error:", err);
    return NextResponse.json(
      { error: "키 저장 중 오류가 발생했습니다." },
      { status: 500 }
    );
  }
}
