import { NextResponse } from "next/server";
import {
  findNearestGenRankRegion,
  GENRANK_KOREAN_REGIONS,
  getKoreanRegionBySlug,
  KNOWN_KOREAN_PLACES,
} from "@/data/korean-regions";
import { LatLng, ResolvedLocationResult } from "@/lib/types";

interface GeminiResolvedHint {
  cleanQuery?: string;
  displayLabel?: string;
  regionSlug?: string;
  isAdjacent?: boolean;
  notice?: string;
}

async function resolveWithGemini(query: string): Promise<GeminiResolvedHint | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  const regionCatalog = GENRANK_KOREAN_REGIONS.map(
    (r) => `${r.slug}:${r.label}(${r.aliases.slice(0, 3).join(",")})`
  ).join(" | ");

  const prompt = `사용자가 한국 내 위치/대학/동네/역 이름을 입력했습니다: "${query}"
아래 GenRank 피트니스 지원 69개 권역 목록 중 가장 알맞은 regionSlug 하나를 골라 JSON만 출력하세요.
만약 입력 지역이 목록에 없는 구/시(예: 서울 성북구 안암/보문, 은평구, 도봉구, 중랑구 등)라면 지리적으로 가장 가까운 인접 지원 권역을 고르고 isAdjacent=true와 1줄 notice를 작성하세요.
cleanQuery는 OpenStreetMap Nominatim에서 정확히 좌표를 찾을 수 있는 한국어 장소명(예: "서울 보문역", "고려대학교 안암캠퍼스", "성수역")으로 정제하세요.

지원 권역:
${regionCatalog}

JSON 형식만 반환:
{"cleanQuery":"...","displayLabel":"...","regionSlug":"...","isAdjacent":false,"notice":""}`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
        apiKey
      )}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: "application/json",
          },
        }),
      }
    );
    clearTimeout(timer);
    if (!res.ok) return null;
    const json = await res.json();
    const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) return null;
    const parsed = JSON.parse(text) as GeminiResolvedHint;
    if (parsed.regionSlug && !getKoreanRegionBySlug(parsed.regionSlug)) {
      delete parsed.regionSlug;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function geocodeKoreanPlace(
  query: string
): Promise<{ coord: LatLng; displayName: string } | null> {
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=kr&accept-language=ko&q=${encodeURIComponent(
      query
    )}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3200);
    const res = await fetch(url, {
      headers: { "User-Agent": "GhostGym-GenRankContest/1.0" },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const arr = await res.json();
    if (Array.isArray(arr) && arr[0]?.lat && arr[0]?.lon) {
      return {
        coord: {
          lat: Number(parseFloat(arr[0].lat).toFixed(5)),
          lng: Number(parseFloat(arr[0].lon).toFixed(5)),
        },
        displayName: String(arr[0].display_name || query).split(",")[0].trim(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { query?: string };
    const rawQuery = (body.query ?? "").trim();
    if (!rawQuery || rawQuery.length < 2) {
      return NextResponse.json(
        { error: "동네, 지하철역, 또는 대학 이름을 2글자 이상 입력해 주세요." },
        { status: 400 }
      );
    }

    const qLower = rawQuery.toLowerCase();

    // 1) 선택적 Gemini LLM 의도/권역 판별 (GEMINI_API_KEY 설정 시 자동 동작)
    const llmHint = await resolveWithGemini(rawQuery);
    const usedGemini = Boolean(llmHint?.regionSlug || llmHint?.cleanQuery);

    // 2) 빠른 정확 대학가·역세권 사전 매칭 (고려대/안암/보문 등 즉시 0ms 대응)
    const knownPlace = KNOWN_KOREAN_PLACES.find((p) =>
      p.keywords.some((kw) => qLower.includes(kw.toLowerCase()))
    );

    // 3) 상세 주소/특정 지점일 경우 Nominatim으로 정밀 좌표 우선 시도
    const cleanQuery = llmHint?.cleanQuery || rawQuery;
    const shouldGeocodeDetailed =
      !knownPlace || rawQuery.length >= 6 || /출구|동|로|길|아파트|기숙사|자취|앞|정문|후문/.test(rawQuery);

    let geocoded: { coord: LatLng; displayName: string } | null = null;
    if (shouldGeocodeDetailed) {
      geocoded = await geocodeKoreanPlace(cleanQuery);
      if (!geocoded && cleanQuery !== rawQuery) {
        geocoded = await geocodeKoreanPlace(rawQuery);
      }
    }

    // 최종 출발 좌표 결정
    let origin: LatLng | null = geocoded?.coord ?? knownPlace?.coord ?? null;
    let originLabel =
      llmHint?.displayLabel ||
      (geocoded ? rawQuery : knownPlace?.label) ||
      rawQuery;

    // 좌표가 아직 없으면 권역 이름 자체 매칭 시도
    if (!origin) {
      const byText = GENRANK_KOREAN_REGIONS.find(
        (r) =>
          r.label.toLowerCase().includes(qLower) ||
          r.aliases.some((a) => qLower.includes(a.toLowerCase()))
      );
      if (byText) {
        origin = byText.center;
        originLabel = rawQuery;
      }
    }

    if (!origin) {
      return NextResponse.json(
        {
          error: `"${rawQuery}" 위치를 찾지 못했습니다. 예: 고려대 안암, 보문역, 성수동, 판교역, 부산 서면`,
        },
        { status: 404 }
      );
    }

    // 4) 최종 GenRank 69개 권역 중 최적 매칭
    const preferredFromLlm = llmHint?.regionSlug
      ? getKoreanRegionBySlug(llmHint.regionSlug)
      : undefined;
    const preferredFromKnown = knownPlace
      ? getKoreanRegionBySlug(knownPlace.regionSlug)
      : undefined;
    const nearest = findNearestGenRankRegion(origin, rawQuery);

    const matchedRegion = preferredFromLlm ?? preferredFromKnown ?? nearest.region;
    const isAdjacentFallback = Boolean(
      llmHint?.isAdjacent ||
        knownPlace?.adjacentNotice ||
        (!nearest.matchedByAlias && nearest.distanceKm > 2.4)
    );

    const notice =
      llmHint?.notice ||
      knownPlace?.adjacentNotice ||
      (isAdjacentFallback
        ? `입력하신 "${originLabel}"은 GenRank 개별 구 지수가 미개설되어, 가장 가까운 권역(${matchedRegion.label}) 실측 AI 추천으로 검산합니다.`
        : undefined);

    const payload: ResolvedLocationResult = {
      query: rawQuery,
      origin,
      originLabel,
      regionKey: matchedRegion.slug,
      regionLabel: matchedRegion.label,
      stationCoord: knownPlace?.stationCoord ?? matchedRegion.stationCoord,
      stationLabel: knownPlace?.stationLabel ?? matchedRegion.stationLabel,
      resolvedBy: usedGemini ? "gemini+geo" : "smart-geo",
      isAdjacentFallback,
      notice,
      supportedCategories: matchedRegion.fitness,
    };

    return NextResponse.json(payload);
  } catch (error) {
    console.error("[/api/resolve-location] error:", error);
    return NextResponse.json(
      { error: "위치 분석 중 오류가 발생했습니다. 다시 시도해 주세요." },
      { status: 500 }
    );
  }
}
