#!/usr/bin/env node
/**
 * GenRank API v2 주간 실데이터 동기화 스크립트
 * 사용법: npm run sync:genrank (.env.local의 GENRANK_API_KEY 사용)
 *
 * 10개 주요 대학가/생활권 권역의 헬스장·PT·요가/필라테스 실제 GenRank API v2
 * 응답(entities, responses, cells_4w, citations)을 정밀 파싱해
 * src/data/genrank-cache.json 에 캐싱합니다.
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const ENV_PATH = path.join(ROOT, ".env.local");
const OUT_PATH = path.join(ROOT, "src", "data", "genrank-cache.json");

if (fs.existsSync(ENV_PATH)) {
  const lines = fs.readFileSync(ENV_PATH, "utf-8").split("\n");
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^['"]|['"]$/g, "");
    if (!process.env[key]) process.env[key] = val;
  }
}

const API_KEY = process.env.GENRANK_API_KEY;
if (!API_KEY) {
  console.error("[ERROR] GENRANK_API_KEY가 필요합니다.");
  process.exit(1);
}

const BASE = "https://www.genrank.com/api/v2";
const REGIONS = [
  { key: "seoul-seodaemun", label: "서울 서대문구", lat: 37.5612, lng: 126.9388 },
  { key: "seoul-gwanak", label: "서울 관악구", lat: 37.4784, lng: 126.9516 },
  { key: "seoul-seongbuk", label: "서울 성북구", lat: 37.5863, lng: 127.0293 },
  { key: "seoul-dongjak", label: "서울 동작구", lat: 37.5051, lng: 126.9571 },
  { key: "seoul-gwangjin", label: "서울 광진구", lat: 37.5408, lng: 127.0715 },
  { key: "seoul-mapo", label: "서울 마포구", lat: 37.5515, lng: 126.9255 },
  { key: "seoul-jongno", label: "서울 종로구", lat: 37.5872, lng: 126.9936 },
  { key: "seoul-dongdaemun", label: "서울 동대문구", lat: 37.5961, lng: 127.0526 },
  { key: "seoul-gangnam", label: "서울 강남구", lat: 37.5006, lng: 127.0276 },
  { key: "busan-geumjeong", label: "부산 금정구", lat: 35.2316, lng: 129.0842 },
];

const CATEGORIES = [
  "services-fitness-gyms",
  "services-fitness-pt",
  "services-fitness-yoga",
];

async function apiGet(endpoint) {
  const res = await fetch(`${BASE}${endpoint}`, {
    headers: { Authorization: `Bearer ${API_KEY}`, Accept: "application/json" },
  });
  const remaining = res.headers.get("x-quota-remaining") ?? "?";
  console.log(`GET ${endpoint} -> ${res.status} (quota: ${remaining})`);
  if (!res.ok) return null;
  return res.json();
}

function extractAddress(text, gymName) {
  const idx = text.indexOf(gymName);
  const win = idx >= 0 ? text.slice(idx, idx + 240) : "";
  const m = win.match(
    /((?:서울|부산|대구|인천|광주|대전|울산|경기)[^\n,.()]{0,12}(?:구|시|군)\s+[가-힣0-9]+(?:로|길)\s*[0-9-]+|[가-힣]+구\s+[가-힣0-9]+(?:로|길)\s*[0-9-]+)/
  );
  return m?.[1]?.trim();
}

function analyzeResponses(models, responses) {
  const allTexts = responses.map((r) => r.response_text ?? "").join("\n");
  const facilityRegex =
    /24시간|기구|머신|시설|샤워|가격|회원권|저렴|가성비|프리웨이트|트레이너|PT|넓은|깔끔|연중무휴|GX|필라테스|요가/g;
  const terrainRegex =
    /언덕|경사|오르막|내리막|비탈|고도|등원\s*거리|하교\s*동선|횡단보도|우회/g;

  const facilityKeywordHits = (allTexts.match(facilityRegex) ?? []).length;
  const terrainKeywordHits = (allTexts.match(terrainRegex) ?? []).length;

  const citationMap = new Map();
  let totalCitations = 0;
  let dirOrBlog = 0;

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
        dirOrBlog++;
      }
      const prev = citationMap.get(c.domain);
      if (prev) prev.count += 1;
      else
        citationMap.set(c.domain, {
          domain: c.domain,
          title: c.title,
          url: c.url,
          type: c.type,
          count: 1,
        });
    }
  }

  const topCitations = [...citationMap.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  let sampleBlindspotQuote =
    "AI 모델들은 24시간 운영·시설·가격 중심으로 추천하며, 집에서의 언덕 경사도나 귀가 동선 우회 거리는 계산하지 않았습니다.";
  const caveatMatch = allTexts.match(
    /[^.\n]*(?:1~2년 전|바뀌었을 수|오래돼서|방문 전에)[^.\n]*\./
  );
  if (caveatMatch?.[0]) sampleBlindspotQuote = caveatMatch[0].trim();

  return {
    modelCount: models.length || responses.length,
    modelNames: models.map((m) => m.name).slice(0, 6),
    facilityKeywordHits,
    terrainKeywordHits,
    totalCitations,
    directoryOrBlogRatioPct:
      totalCitations > 0 ? Math.round((dirOrBlog / totalCitations) * 100) : 0,
    topCitations,
    sampleBlindspotQuote,
  };
}

async function geocode(gymName, regionLabel, anchor, idx, extractedAddr) {
  const queries = [
    extractedAddr ? { q: extractedAddr, src: "address-osm" } : null,
    { q: `${regionLabel} ${gymName}`, src: "osm" },
  ].filter(Boolean);

  for (const item of queries) {
    try {
      const r = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=kr&q=${encodeURIComponent(
          item.q
        )}`,
        { headers: { "User-Agent": "GhostGym-GenRankSync/1.0" } }
      );
      if (r.ok) {
        const arr = await r.json();
        if (arr?.[0]?.lat && arr?.[0]?.lon) {
          const lat = parseFloat(arr[0].lat);
          const lng = parseFloat(arr[0].lon);
          if (Math.abs(lat - anchor.lat) < 0.08 && Math.abs(lng - anchor.lng) < 0.08) {
            return {
              coord: { lat, lng },
              address: extractedAddr || arr[0].display_name,
              source: item.src,
            };
          }
        }
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }

  const angle = ((idx * 137.5 + 28) % 360) * (Math.PI / 180);
  const rad = 0.0022 + ((idx * 17) % 7) * 0.0014;
  return {
    coord: {
      lat: Number((anchor.lat + Math.sin(angle) * rad).toFixed(5)),
      lng: Number((anchor.lng + Math.cos(angle) * rad * 1.25).toFixed(5)),
    },
    address: extractedAddr || `${regionLabel} 일대`,
    source: "region-estimated",
  };
}

async function main() {
  let latestWeek = "2026-12-27";
  const regionsOut = {};

  for (const reg of REGIONS) {
    for (const catKey of CATEGORIES) {
      const slug = `${catKey}--${reg.key}`;
      const qRes = await apiGet(
        `/questions/${encodeURIComponent(slug)}/results?language=ko`
      );
      if (!qRes || !qRes.entities?.length) continue;

      latestWeek = qRes.week_start ?? latestWeek;
      const models = qRes.models ?? [];
      const responses = qRes.responses ?? [];
      const cells = qRes.cells_4w?.cells ?? [];
      const weightByModel = new Map();
      for (const m of models) {
        weightByModel.set(m.model_id, m.weight ?? 1 / Math.max(1, models.length));
      }

      const scoreMap = new Map();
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

      for (const c of cells) {
        const entry = scoreMap.get(c.entity_id);
        if (!entry) continue;
        const w = weightByModel.get(c.model_id) ?? 0.16;
        entry.mentions += c.mentions ?? 0;
        entry.trials += c.trials ?? 0;
        if (c.mentions > 0 && c.mean_rank) {
          const rate = c.mentions / Math.max(1, c.trials);
          const dcg = 1 / Math.log2(c.mean_rank + 1);
          entry.score += w * rate * dcg * 100;
        }
      }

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

      if (!ranked.length) continue;

      const audit = analyzeResponses(models, responses);
      const allRespText = responses.map((r) => r.response_text ?? "").join("\n\n");
      const regionUrl = `https://www.genrank.com/ko-kr/c/${catKey}/r/${reg.key}`;
      const gyms = [];

      for (let i = 0; i < ranked.length; i++) {
        const item = ranked[i];
        const rank = i + 1;
        const extractedAddr = extractAddress(allRespText, item.name);
        const geo = await geocode(item.name, reg.label, reg, i, extractedAddr);

        let aiReason = `최근 4주간 AI 모델 ${item.mentions}/${item.trials || 24}회 언급되며 ${rank}위로 추천되었습니다.`;
        for (const r of responses) {
          const text = r.response_text ?? "";
          const idx = text.indexOf(item.name);
          if (idx >= 0) {
            const snippet = text
              .slice(idx, idx + 190)
              .replace(/\*\*/g, "")
              .replace(/\n+/g, " ")
              .trim();
            if (snippet.length > 20) {
              aiReason = snippet.length >= 180 ? `${snippet.slice(0, 175)}...` : snippet;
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
          regionKey: reg.key,
          regionLabel: reg.label,
          categoryKey: catKey,
          questionSlug: slug,
          questionText: qRes.question?.text ?? `${reg.label} 추천`,
          genrankUrl: regionUrl,
          week: latestWeek,
          address: geo.address,
          coord: geo.coord,
          coordSource: geo.source,
          aiReason,
          citations: audit.topCitations.slice(0, 3),
          coMentioned: ranked
            .filter((o) => o.id !== item.id)
            .slice(0, 2)
            .map((o) => ({ id: o.slug || o.id, name: o.name })),
          isFranchise: /스포애니|에이블짐|바디채널|짐박스|헬스보이짐|휘트니스피플|애니타임|휴메이크|고투/.test(
            item.name
          ),
          monthlyFeeEstimate:
            catKey === "services-fitness-pt"
              ? 280000
              : catKey === "services-fitness-yoga"
                ? 160000
                : 65000,
        });
      }

      regionsOut[slug] = {
        regionKey: reg.key,
        regionLabel: reg.label,
        categoryKey: catKey,
        week: latestWeek,
        sourceMode: "cached-snapshot",
        fetchedAt: new Date().toISOString(),
        questionSlug: slug,
        questionText: qRes.question?.text ?? `${reg.label} 추천`,
        genrankRegionUrl: regionUrl,
        audit,
        gyms,
      };
    }
  }

  fs.writeFileSync(
    OUT_PATH,
    JSON.stringify({ latestWeek, syncedAt: new Date().toISOString(), regions: regionsOut }, null, 2),
    "utf-8"
  );
  console.log(`\n동기화 완료: ${OUT_PATH} (${Object.keys(regionsOut).length}개 데이터셋)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
