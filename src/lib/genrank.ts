import fs from "node:fs";
import path from "node:path";
import { CAMPUS_PRESETS, getCampusByRegionKey } from "@/data/campuses";
import { getKoreanRegionBySlug } from "@/data/korean-regions";
import { DEMO_FALLBACK_DATASETS } from "@/data/genrank-fallback";
import {
  AiCitationItem,
  AiResponseAudit,
  FitnessCategoryKey,
  GenRankGymEntity,
  GenRankRegionDataset,
  GenRankStatusResponse,
  LatLng,
} from "@/lib/types";
import { buildGenRankEntityUrl } from "@/lib/genrank-links";

const GENRANK_API_BASE = "https://www.genrank.com/api/v2";
const CACHE_FILE_PATH = path.join(process.cwd(), "src", "data", "genrank-cache.json");

interface DiskCacheShape {
  latestWeek: string;
  syncedAt: string;
  regions: Record<string, GenRankRegionDataset>;
}

interface RawGenRankModel {
  model_id: string;
  name: string;
  provider?: string;
  weight?: number;
}

interface RawGenRankCell {
  entity_id: string;
  model_id: string;
  trials: number;
  mentions: number;
  mean_rank: number | null;
}

interface RawGenRankResponse {
  model_id: string;
  response_text?: string;
  entities?: { id: string; slug?: string; name: string; rank?: number }[];
  citations?: { url?: string; domain?: string; title?: string; type?: string }[];
}

interface RawQuestionResults {
  week_start?: string;
  question?: { id?: string; slug?: string; text?: string };
  models?: RawGenRankModel[];
  entities?: { id: string; slug?: string; name: string }[];
  responses?: RawGenRankResponse[];
  cells_4w?: { from_week?: string; to_week?: string; cells?: RawGenRankCell[] };
}

const memoryCache = new Map<string, { expiresAt: number; data: GenRankRegionDataset }>();

export function clearGenRankMemoryCache(): void {
  memoryCache.clear();
}

function getApiKey(): string | null {
  const key = process.env.GENRANK_API_KEY?.trim();
  return key && key.length > 0 ? key : null;
}

export async function genrankFetch<T>(
  endpoint: string,
  revalidateSeconds = 86400
): Promise<T | null> {
  const apiKey = getApiKey();
  if (!apiKey) return null;

  const url = endpoint.startsWith("http")
    ? endpoint
    : `${GENRANK_API_BASE}${endpoint}`;

  try {
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json",
      },
      next: { revalidate: revalidateSeconds },
    });
    if (!res.ok) {
      console.warn(`[GenRank API] ${endpoint} -> HTTP ${res.status}`);
      return null;
    }
    return (await res.json()) as T;
  } catch (err) {
    console.warn(`[GenRank API] ${endpoint} failed:`, err);
    return null;
  }
}

function readDiskCache(): DiskCacheShape | null {
  try {
    if (!fs.existsSync(CACHE_FILE_PATH)) return null;
    const raw = fs.readFileSync(CACHE_FILE_PATH, "utf-8");
    return JSON.parse(raw) as DiskCacheShape;
  } catch {
    return null;
  }
}

export function extractAddressFromText(text: string, gymName: string): string | undefined {
  const idx = text.indexOf(gymName);
  const windowText = idx >= 0 ? text.slice(idx, idx + 240) : "";
  const match = windowText.match(
    /((?:서울|부산|대구|인천|광주|대전|울산|경기)[^\n,.()]{0,12}(?:구|시|군)\s+[가-힣0-9]+(?:로|길)\s*[0-9-]+|[가-힣]+구\s+[가-힣0-9]+(?:로|길)\s*[0-9-]+)/
  );
  return match?.[1]?.trim();
}

export function analyzeAiResponses(
  models: RawGenRankModel[],
  responses: RawGenRankResponse[]
): AiResponseAudit {
  const allTexts = responses.map((r) => r.response_text ?? "").join("\n");

  const facilityRegex =
    /24시간|기구|머신|시설|샤워|가격|회원권|저렴|가성비|프리웨이트|트레이너|PT|넓은|깔끔|연중무휴|GX/g;
  const terrainRegex =
    /언덕|경사|오르막|내리막|비탈|고도|등원\s*거리|하교\s*동선|횡단보도|우회/g;

  const facilityKeywordHits = (allTexts.match(facilityRegex) ?? []).length;
  const terrainKeywordHits = (allTexts.match(terrainRegex) ?? []).length;

  const citationMap = new Map<string, AiCitationItem>();
  let totalCitations = 0;
  let dirOrBlogCount = 0;

  for (const r of responses) {
    for (const c of r.citations ?? []) {
      if (!c.domain) continue;
      totalCitations++;
      const t = (c.type ?? "").toLowerCase();
      if (
        t === "directory" ||
        t === "blog" ||
        c.domain.includes("blog") ||
        c.domain.includes("cafe") ||
        c.domain.includes("soonwidot") ||
        c.domain.includes("woondoc")
      ) {
        dirOrBlogCount++;
      }
      const existing = citationMap.get(c.domain);
      if (existing) {
        existing.count += 1;
      } else {
        citationMap.set(c.domain, {
          domain: c.domain,
          title: c.title,
          url: c.url,
          type: c.type,
          count: 1,
        });
      }
    }
  }

  const topCitations = [...citationMap.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  // 오래된 정보/접근성 맹점 인용구 추출
  let sampleBlindspotQuote =
    "AI 모델들은 24시간 운영·기구·가격을 중심으로 추천하며, 집에서의 언덕 경사도나 귀가 동선 우회 거리는 계산하지 않았습니다.";
  const caveatMatch = allTexts.match(/[^.\n]*(?:1~2년 전|바뀌었을 수|확인|오래돼서)[^.\n]*\./);
  if (caveatMatch?.[0]) {
    sampleBlindspotQuote = caveatMatch[0].trim();
  }

  return {
    modelCount: models.length || responses.length,
    modelNames: models.map((m) => m.name).slice(0, 6),
    facilityKeywordHits,
    terrainKeywordHits,
    totalCitations,
    directoryOrBlogRatioPct:
      totalCitations > 0 ? Math.round((dirOrBlogCount / totalCitations) * 100) : 0,
    topCitations,
    sampleBlindspotQuote,
  };
}

export async function geocodeGymLocation(
  gymName: string,
  regionLabel: string,
  anchor: LatLng,
  seedIndex: number,
  extractedAddress?: string
): Promise<{
  coord: LatLng;
  address?: string;
  source: "kakao" | "osm" | "address-osm" | "region-estimated";
}> {
  const kakaoKey = process.env.KAKAO_REST_API_KEY?.trim();
  const cleanRegion = regionLabel.replace(/\(.*\)/g, "").trim();
  const query = `${cleanRegion} ${gymName}`.trim();

  if (kakaoKey) {
    try {
      const url = `https://dapi.kakao.com/v2/local/search/keyword.json?query=${encodeURIComponent(
        query
      )}&x=${anchor.lng}&y=${anchor.lat}&radius=5000&size=1`;
      const res = await fetch(url, {
        headers: { Authorization: `KakaoAK ${kakaoKey}` },
        next: { revalidate: 86400 * 7 },
      });
      if (res.ok) {
        const json = await res.json();
        const doc = json?.documents?.[0];
        if (doc?.y && doc?.x) {
          return {
            coord: { lat: parseFloat(doc.y), lng: parseFloat(doc.x) },
            address: doc.road_address_name || doc.address_name,
            source: "kakao",
          };
        }
      }
    } catch {
      // fall through
    }
  }

  // AI 원문에서 추출한 실제 도로명 주소가 있으면 최우선 지오코딩
  const osmQueries = [
    extractedAddress ? { q: extractedAddress, src: "address-osm" as const } : null,
    { q: query, src: "osm" as const },
  ].filter(Boolean) as { q: string; src: "address-osm" | "osm" }[];

  for (const item of osmQueries) {
    try {
      const osmUrl = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=kr&q=${encodeURIComponent(
        item.q
      )}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2000);
      const res = await fetch(osmUrl, {
        headers: { "User-Agent": "GhostGym-GenRankContest/1.0" },
        signal: controller.signal,
        next: { revalidate: 86400 * 7 },
      });
      clearTimeout(timer);
      if (res.ok) {
        const arr = await res.json();
        if (Array.isArray(arr) && arr[0]?.lat && arr[0]?.lon) {
          const lat = parseFloat(arr[0].lat);
          const lng = parseFloat(arr[0].lon);
          if (
            Math.abs(lat - anchor.lat) < 0.08 &&
            Math.abs(lng - anchor.lng) < 0.08
          ) {
            return {
              coord: { lat, lng },
              address: extractedAddress || arr[0].display_name,
              source: item.src,
            };
          }
        }
      }
    } catch {
      // continue
    }
  }

  const angle = ((seedIndex * 137.5 + 32) % 360) * (Math.PI / 180);
  const radiusDeg = 0.0022 + ((seedIndex * 17) % 7) * 0.0014;
  return {
    coord: {
      lat: Number((anchor.lat + Math.sin(angle) * radiusDeg).toFixed(5)),
      lng: Number((anchor.lng + Math.cos(angle) * radiusDeg * 1.25).toFixed(5)),
    },
    address: extractedAddress || `${cleanRegion} 일대`,
    source: "region-estimated",
  };
}

function buildFallbackRegion(
  regionKey: string,
  categoryKey: FitnessCategoryKey
): GenRankRegionDataset {
  const defaultAudit: AiResponseAudit = {
    modelCount: 6,
    modelNames: ["Claude Haiku 5.5", "GPT", "Gemini", "Naver AI", "Google AI"],
    facilityKeywordHits: 28,
    terrainKeywordHits: 0,
    totalCitations: 18,
    directoryOrBlogRatioPct: 83,
    topCitations: [
      { domain: "blog.naver.com", count: 9, type: "blog" },
      { domain: "woondoc.com", count: 5, type: "directory" },
      { domain: "soonwidot.co.kr", count: 4, type: "directory" },
    ],
    sampleBlindspotQuote:
      "AI 답변은 24시간 운영·시설·가격 중심으로 추천하며, 출발지 기준 언덕 경사도와 귀가 동선 우회는 고려하지 않았습니다.",
  };

  if (categoryKey === "services-fitness-gyms" && DEMO_FALLBACK_DATASETS[regionKey]) {
    const base = DEMO_FALLBACK_DATASETS[regionKey];
    return {
      ...base,
      categoryKey,
      audit: base.audit ?? defaultAudit,
    };
  }

  const campus = getCampusByRegionKey(regionKey) ?? CAMPUS_PRESETS[0];
  const base = DEMO_FALLBACK_DATASETS["seoul-seodaemun"];
  const slug = `${categoryKey}--${campus.regionKey}`;
  const regionUrl = `https://www.genrank.com/ko-kr/c/${categoryKey}/r/${campus.regionKey}`;
  const areaShort = campus.shortName.split("·")[0];
  const labelWord =
    categoryKey === "services-fitness-pt"
      ? "PT 스튜디오"
      : categoryKey === "services-fitness-yoga"
        ? "요가·필라테스"
        : "헬스장";

  const gyms: GenRankGymEntity[] = base.gyms.map((g, idx) => {
    const angle = ((idx * 132 + 25) * Math.PI) / 180;
    const dist = 0.0022 + idx * 0.0022;
    return {
      ...g,
      id: `${campus.regionKey}-${categoryKey}-${idx + 1}`,
      name:
        categoryKey === "services-fitness-gyms"
          ? g.name
              .replace("신촌역점", `${areaShort}역점`)
              .replace("신촌점", `${areaShort}점`)
              .replace("연대이대3호점", `${areaShort}점`)
          : `${areaShort} ${labelWord} 추천 ${idx + 1}위`,
      regionKey: campus.regionKey,
      regionLabel: campus.regionLabel,
      categoryKey,
      questionSlug: slug,
      questionText: `${areaShort} ${labelWord} 추천해 줘`,
      genrankUrl: regionUrl,
      address: `${campus.regionLabel} 일대`,
      coord: {
        lat: Number(
          (campus.campusCenter.lat + Math.sin(angle) * dist).toFixed(5)
        ),
        lng: Number(
          (campus.campusCenter.lng + Math.cos(angle) * dist * 1.22).toFixed(5)
        ),
      },
    };
  });

  return {
    regionKey: campus.regionKey,
    regionLabel: campus.regionLabel,
    categoryKey,
    week: base.week,
    sourceMode: "demo-awaiting-key",
    fetchedAt: base.fetchedAt,
    questionSlug: slug,
    questionText: `${areaShort} ${labelWord} 추천해 줘`,
    genrankRegionUrl: regionUrl,
    audit: defaultAudit,
    gyms,
  };
}

/**
 * 실제 GenRank API v2 (`GET /questions/{categoryKey}--{regionKey}/results?language=ko`)를
 * 정확히 파싱해 4주 가중치 순위, AI 원문 답변, 인용 출처, 맹점 팩트체크를 생성합니다.
 */
async function fetchLiveRegionFromGenRank(
  regionKey: string,
  categoryKey: FitnessCategoryKey
): Promise<GenRankRegionDataset | null> {
  if (!getApiKey()) return null;

  const campus = getCampusByRegionKey(regionKey);
  const koreanRegion = getKoreanRegionBySlug(regionKey);
  const questionSlug = `${categoryKey}--${regionKey}`;
  const regionUrl = `https://www.genrank.com/ko-kr/c/${categoryKey}/r/${regionKey}`;
  const matchedRegionLabel = koreanRegion?.label ?? campus?.regionLabel ?? regionKey;
  const anchor = koreanRegion?.center ?? campus?.campusCenter ?? { lat: 37.5551, lng: 126.9369 };

  const qRes = await genrankFetch<RawQuestionResults>(
    `/questions/${encodeURIComponent(questionSlug)}/results?language=ko`,
    86400
  );

  if (!qRes || !qRes.entities?.length) return null;

  const week = qRes.week_start ?? "2026-12-27";
  const models = qRes.models ?? [];
  const responses = qRes.responses ?? [];
  const cells = qRes.cells_4w?.cells ?? [];
  const weightByModel = new Map<string, number>();
  for (const m of models) {
    weightByModel.set(m.model_id, m.weight ?? 1 / Math.max(1, models.length));
  }

  // 엔티티별 4주 가중치 점수(nDCG 기반) 및 언급 횟수 계산
  const scoreMap = new Map<
    string,
    { id: string; slug?: string; name: string; score: number; mentions: number; trials: number }
  >();
  for (const e of qRes.entities) {
    scoreMap.set(e.id, {
      id: e.id,
      slug: e.slug,
      name: e.name,
      score: 0,
      mentions: 0,
      trials: 0,
    });
  }

  for (const cell of cells) {
    const entry = scoreMap.get(cell.entity_id);
    if (!entry) continue;
    const w = weightByModel.get(cell.model_id) ?? 0.16;
    entry.mentions += cell.mentions ?? 0;
    entry.trials += cell.trials ?? 0;
    if (cell.mentions > 0 && cell.mean_rank) {
      const mentionRate = cell.mentions / Math.max(1, cell.trials);
      const dcg = 1 / Math.log2(cell.mean_rank + 1);
      entry.score += w * mentionRate * dcg * 100;
    }
  }

  // cells_4w에 점수가 0인 경우 최신 responses.entities 순위로 보조 계산
  for (const r of responses) {
    const w = weightByModel.get(r.model_id) ?? 0.16;
    for (const e of r.entities ?? []) {
      const entry = scoreMap.get(e.id);
      if (!entry) continue;
      if (entry.score === 0 && e.rank) {
        entry.score += (w * 100) / Math.log2(e.rank + 1);
        entry.mentions += 1;
        entry.trials = Math.max(entry.trials, responses.length);
      }
    }
  }

  const ranked = [...scoreMap.values()]
    .filter((x) => x.score > 0 || x.mentions > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 7);

  if (ranked.length === 0) return null;

  const audit = analyzeAiResponses(models, responses);
  const allRespText = responses.map((r) => r.response_text ?? "").join("\n\n");
  const gyms: GenRankGymEntity[] = [];

  for (let i = 0; i < ranked.length; i++) {
    const item = ranked[i];
    const rank = i + 1;
    const extractedAddr = extractAddressFromText(allRespText, item.name);
    const geo = await geocodeGymLocation(
      item.name,
      matchedRegionLabel,
      anchor,
      i,
      extractedAddr
    );

    // 실제 AI 원문 답변에서 해당 지점 설명 문장 추출
    let aiReason = `${qRes.question?.text ?? matchedRegionLabel} 질문에서 최근 4주간 ${item.mentions}/${item.trials || 24}회 언급되며 AI ${rank}위에 올랐습니다.`;
    for (const r of responses) {
      const text = r.response_text ?? "";
      const idx = text.indexOf(item.name);
      if (idx >= 0) {
        const after = text
          .slice(idx, idx + 190)
          .replace(/\*\*/g, "")
          .replace(/\n+/g, " ")
          .trim();
        if (after.length > 20) {
          aiReason = after.length >= 180 ? `${after.slice(0, 175)}...` : after;
          break;
        }
      }
    }

    gyms.push({
      id: item.slug || item.id,
      slug: item.slug,
      name: item.name,
      rank,
      previousRank: null,
      score: Math.round(item.score * 10) / 10,
      mentions4w: item.mentions,
      trials4w: item.trials || 24,
      regionKey,
      regionLabel: matchedRegionLabel,
      categoryKey,
      questionSlug,
      questionText: qRes.question?.text ?? `${matchedRegionLabel} 추천`,
      genrankUrl: buildGenRankEntityUrl({
        id: item.slug || item.id,
        slug: item.slug,
        rank,
        categoryKey,
        regionKey,
      }),
      week,
      address: geo.address,
      coord: geo.coord,
      coordSource: geo.source,
      aiReason,
      citations: audit.topCitations.slice(0, 3),
      coMentioned: ranked
        .filter((o) => o.id !== item.id)
        .slice(0, 2)
        .map((o) => ({ id: o.slug || o.id, name: o.name })),
      isFranchise:
        /스포애니|에이블짐|바디채널|짐박스|헬스보이짐|휘트니스피플|애니타임|휴메이크|고투/.test(
          item.name
        ),
      monthlyFeeEstimate:
        categoryKey === "services-fitness-pt"
          ? 280000
          : categoryKey === "services-fitness-yoga"
            ? 160000
            : 65000,
    });
  }

  return {
    regionKey,
    regionLabel: matchedRegionLabel,
    categoryKey,
    week,
    sourceMode: "live-api",
    fetchedAt: new Date().toISOString(),
    questionSlug,
    questionText: qRes.question?.text ?? `${matchedRegionLabel} 헬스장 추천해 줘`,
    genrankRegionUrl: regionUrl,
    audit,
    gyms,
  };
}

export async function getRegionGymDataset(
  regionKey: string,
  categoryKey: FitnessCategoryKey = "services-fitness-gyms"
): Promise<GenRankRegionDataset> {
  const cacheKey = `${categoryKey}--${regionKey}`;
  const mem = memoryCache.get(cacheKey);
  if (mem && mem.expiresAt > Date.now()) {
    return mem.data;
  }

  const disk = readDiskCache();
  if (disk?.regions?.[cacheKey]?.gyms?.length) {
    const cached = disk.regions[cacheKey];
    memoryCache.set(cacheKey, {
      expiresAt: Date.now() + 1000 * 60 * 30,
      data: cached,
    });
    return cached;
  }

  const live = await fetchLiveRegionFromGenRank(regionKey, categoryKey);
  if (live) {
    memoryCache.set(cacheKey, {
      expiresAt: Date.now() + 1000 * 60 * 60 * 6,
      data: live,
    });
    return live;
  }

  // 해당 권역에 PT/요가 지수가 아직 없는 경우, 같은 권역의 실측 헬스장 지수로 폴백
  if (categoryKey !== "services-fitness-gyms") {
    const gymFallbackKey = `services-fitness-gyms--${regionKey}`;
    if (disk?.regions?.[gymFallbackKey]?.gyms?.length) {
      return disk.regions[gymFallbackKey];
    }
    const liveGym = await fetchLiveRegionFromGenRank(regionKey, "services-fitness-gyms");
    if (liveGym) {
      memoryCache.set(gymFallbackKey, {
        expiresAt: Date.now() + 1000 * 60 * 60 * 6,
        data: liveGym,
      });
      return liveGym;
    }
  }

  return buildFallbackRegion(regionKey, categoryKey);
}

export async function getGymByIdAcrossRegions(
  gymId: string
): Promise<{ dataset: GenRankRegionDataset; gym: GenRankGymEntity } | null> {
  const categories: FitnessCategoryKey[] = [
    "services-fitness-gyms",
    "services-fitness-pt",
    "services-fitness-yoga",
  ];
  for (const campus of CAMPUS_PRESETS) {
    for (const cat of categories) {
      const dataset = await getRegionGymDataset(campus.regionKey, cat);
      const gym = dataset.gyms.find((g) => g.id === gymId || g.slug === gymId);
      if (gym) return { dataset, gym };
    }
  }
  return null;
}

interface RawRunsResponse {
  runs?: { week_start?: string; status?: string }[];
  latest_week?: string;
}

let lastKnownLiveWeek: string | null = null;
let statusCache: { expiresAt: number; value: GenRankStatusResponse } | null = null;

/**
 * GenRank API v2 `GET /runs?language=ko`를 주기적으로 확인해
 * 새로운 주간 측정(week_start)이 발표되면 메모리 캐시를 자동 무효화합니다.
 */
export async function checkLatestGenRankStatus(
  forceRefresh = false
): Promise<GenRankStatusResponse> {
  if (!forceRefresh && statusCache && statusCache.expiresAt > Date.now()) {
    return statusCache.value;
  }

  const disk = readDiskCache();
  const cachedWeek = disk?.latestWeek ?? "2026-12-27";
  const cachedRegionCount = disk?.regions
    ? Object.keys(disk.regions).length
    : 0;

  let latestWeek = cachedWeek;
  let source: "live-runs-api" | "disk-cache" = "disk-cache";

  const runsData = await genrankFetch<RawRunsResponse>("/runs?language=ko", 3600);
  if (runsData) {
    const detected =
      runsData.latest_week ||
      runsData.runs?.find((r) => r.week_start)?.week_start;
    if (detected) {
      latestWeek = detected;
      source = "live-runs-api";
      if (lastKnownLiveWeek && lastKnownLiveWeek !== detected) {
        clearGenRankMemoryCache();
      }
      lastKnownLiveWeek = detected;
    }
  }

  const value: GenRankStatusResponse = {
    latestWeek,
    cachedWeek,
    hasNewWeek: latestWeek !== cachedWeek,
    checkedAt: new Date().toISOString(),
    source,
    cachedRegionCount,
    nextScheduledCheckKst: "매주 월요일 12:00 KST (Vercel Cron)",
  };

  statusCache = {
    expiresAt: Date.now() + 1000 * 60 * 30,
    value,
  };
  return value;
}
