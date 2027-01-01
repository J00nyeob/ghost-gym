import { NextResponse } from "next/server";
import { LatLng } from "@/lib/types";

export interface PlaceCandidate {
  name: string;
  address: string;
  category?: string;
  coord: LatLng;
  distanceM?: number;
  source: "tmap" | "naver" | "kakao" | "osm";
  naverPlaceUrl: string;
}

interface ResolvePlaceBody {
  query?: string;
  near?: LatLng;
  regionLabel?: string;
  mode?: "search" | "nearby";
}

function haversineM(a: LatLng, b: LatLng): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x)));
}

function stripHtml(text: string): string {
  return text.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").trim();
}

function buildNaverPlaceUrl(name: string, address?: string): string {
  const q = address ? `${address.split(" ").slice(0, 2).join(" ")} ${name}` : name;
  return `https://map.naver.com/p/search/${encodeURIComponent(q.trim())}`;
}

function parseNaverWgs84(mapx?: string, mapy?: string): LatLng | null {
  const rx = Number(mapx);
  const ry = Number(mapy);
  if (!Number.isFinite(rx) || !Number.isFinite(ry) || rx === 0 || ry === 0) {
    return null;
  }
  // 2023.08 이후 네이버 지역 검색 API는 WGS84 * 1e7 정수 반환
  const lng = rx > 1000 ? rx / 1e7 : rx;
  const lat = ry > 1000 ? ry / 1e7 : ry;
  if (lat >= 33 && lat <= 39.5 && lng >= 124 && lng <= 132) {
    return {
      lat: Number(lat.toFixed(5)),
      lng: Number(lng.toFixed(5)),
    };
  }
  return null;
}

async function searchTmapPois(
  query: string,
  near?: LatLng,
  nearbyOnly = false
): Promise<PlaceCandidate[]> {
  const tmapKey = process.env.TMAP_APP_KEY?.trim();
  if (!tmapKey) return [];

  try {
    const params = new URLSearchParams({
      version: "1",
      searchKeyword: query,
      count: nearbyOnly ? "14" : "10",
      resCoordType: "WGS84GEO",
      reqCoordType: "WGS84GEO",
    });
    if (near) {
      params.set("centerLon", String(near.lng));
      params.set("centerLat", String(near.lat));
      params.set("radius", nearbyOnly ? "3" : "10");
      params.set("searchtypCd", nearbyOnly ? "R" : "A");
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(
      `https://apis.openapi.sk.com/tmap/pois?${params.toString()}`,
      {
        headers: {
          appKey: tmapKey,
          Accept: "application/json",
        },
        signal: controller.signal,
      }
    );
    clearTimeout(timer);
    if (!res.ok) return [];

    const json = await res.json();
    const pois = json?.searchPoiInfo?.pois?.poi;
    if (!Array.isArray(pois)) return [];

    const seen = new Set<string>();
    const out: PlaceCandidate[] = [];

    for (const p of pois) {
      const name = String(p?.name || "").trim();
      if (!name) continue;
      // 주차장·입구 같은 부속 POI 필터링
      if (/(주차장|출입구|입구|출구|매표소)$/.test(name)) continue;

      const lat = parseFloat(p?.noorLat || p?.frontLat || "");
      const lng = parseFloat(p?.noorLon || p?.frontLon || "");
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      const coord = {
        lat: Number(lat.toFixed(5)),
        lng: Number(lng.toFixed(5)),
      };

      const key = `${name}:${coord.lat.toFixed(4)}:${coord.lng.toFixed(4)}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const newAddr = p?.newAddressList?.newAddress?.[0]?.fullAddressRoad;
      const fallbackAddr = [
        p?.upperAddrName,
        p?.middleAddrName,
        p?.roadName || p?.lowerAddrName,
        p?.firstBuildNo,
      ]
        .filter(Boolean)
        .join(" ");
      const address = String(newAddr || fallbackAddr || "").trim();

      out.push({
        name,
        address,
        category: p?.lowerBizName || p?.middleBizName || undefined,
        coord,
        distanceM: near ? haversineM(near, coord) : undefined,
        source: "tmap",
        naverPlaceUrl: buildNaverPlaceUrl(name, address),
      });
    }

    if (near) {
      out.sort((a, b) => (a.distanceM ?? 999999) - (b.distanceM ?? 999999));
    }
    return out.slice(0, nearbyOnly ? 10 : 8);
  } catch {
    return [];
  }
}

async function searchNaverLocal(
  query: string,
  near?: LatLng,
  regionHint?: string
): Promise<PlaceCandidate[]> {
  const clientId = process.env.NAVER_SEARCH_CLIENT_ID?.trim();
  const clientSecret = process.env.NAVER_SEARCH_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return [];

  const queries =
    regionHint && !query.includes(regionHint)
      ? [`${regionHint} ${query}`, query]
      : [query];

  const seen = new Set<string>();
  const out: PlaceCandidate[] = [];

  for (const q of queries) {
    try {
      const params = new URLSearchParams({
        query: q,
        display: "5",
        sort: "random",
      });
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(
        `https://openapi.naver.com/v1/search/local.json?${params.toString()}`,
        {
          headers: {
            "X-Naver-Client-Id": clientId,
            "X-Naver-Client-Secret": clientSecret,
          },
          signal: controller.signal,
        }
      );
      clearTimeout(timer);
      if (!res.ok) continue;

      const json = await res.json();
      const items = Array.isArray(json?.items) ? json.items : [];
      for (const item of items) {
        const name = stripHtml(String(item.title || ""));
        const address = String(item.roadAddress || item.address || regionHint || "").trim();
        const coord = parseNaverWgs84(item.mapx, item.mapy);
        if (!name || !coord) continue;
        const key = `${name}:${coord.lat.toFixed(4)}:${coord.lng.toFixed(4)}`;
        if (seen.has(key)) continue;
        seen.add(key);

        out.push({
          name,
          address,
          category: String(item.category || "").split(">").pop()?.trim() || undefined,
          coord,
          distanceM: near ? haversineM(near, coord) : undefined,
          source: "naver",
          naverPlaceUrl: buildNaverPlaceUrl(name, address),
        });
      }
      if (out.length >= 5) break;
    } catch {
      // ignore and try next query
    }
  }

  if (near) {
    out.sort((a, b) => (a.distanceM ?? 999999) - (b.distanceM ?? 999999));
  }
  return out.slice(0, 6);
}

async function searchKakaoLocal(
  query: string,
  near?: LatLng
): Promise<PlaceCandidate[]> {
  const kakaoKey = process.env.KAKAO_REST_API_KEY?.trim();
  if (!kakaoKey) return [];

  try {
    const params = new URLSearchParams({
      query,
      size: "8",
    });
    if (near) {
      params.set("x", String(near.lng));
      params.set("y", String(near.lat));
      params.set("radius", "5000");
      params.set("sort", "distance");
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(
      `https://dapi.kakao.com/v2/local/search/keyword.json?${params.toString()}`,
      {
        headers: { Authorization: `KakaoAK ${kakaoKey}` },
        signal: controller.signal,
      }
    );
    clearTimeout(timer);
    if (!res.ok) return [];

    const json = await res.json();
    const docs = Array.isArray(json?.documents) ? json.documents : [];
    return docs
      .filter((d: { x?: string; y?: string }) => d.x && d.y)
      .map((d: {
        place_name?: string;
        road_address_name?: string;
        address_name?: string;
        category_name?: string;
        x: string;
        y: string;
        distance?: string;
      }) => {
        const coord = {
          lat: Number(parseFloat(d.y).toFixed(5)),
          lng: Number(parseFloat(d.x).toFixed(5)),
        };
        const name = d.place_name || query;
        const address = d.road_address_name || d.address_name || "";
        return {
          name,
          address,
          category: d.category_name?.split(">").pop()?.trim() || undefined,
          coord,
          distanceM: d.distance
            ? Number(d.distance)
            : near
              ? haversineM(near, coord)
              : undefined,
          source: "kakao" as const,
          naverPlaceUrl: buildNaverPlaceUrl(name, address),
        };
      });
  } catch {
    return [];
  }
}

async function searchOsmOverpassNearby(near: LatLng): Promise<PlaceCandidate[]> {
  try {
    const overpassQuery = `[out:json][timeout:4];(node["leisure"="fitness_centre"](around:1800,${near.lat},${near.lng});way["leisure"="fitness_centre"](around:1800,${near.lat},${near.lng});node["sport"="fitness"](around:1800,${near.lat},${near.lng});way["sport"="fitness"](around:1800,${near.lat},${near.lng}););out center 12;`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3800);
    const res = await fetch("https://overpass-api.de/api/interpreter", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "GhostGym-GenRankContest/1.0",
      },
      body: `data=${encodeURIComponent(overpassQuery)}`,
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return [];

    const json = await res.json();
    const elements = Array.isArray(json?.elements) ? json.elements : [];
    const seen = new Set<string>();
    const out: PlaceCandidate[] = [];

    for (const el of elements) {
      const name = String(el.tags?.["name:ko"] || el.tags?.name || "").trim();
      const lat = el.lat ?? el.center?.lat;
      const lng = el.lon ?? el.center?.lon;
      if (!name || typeof lat !== "number" || typeof lng !== "number") continue;
      if (seen.has(name)) continue;
      seen.add(name);

      const coord = { lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)) };
      const address = [
        el.tags?.["addr:district"],
        el.tags?.["addr:street"],
        el.tags?.["addr:housenumber"],
      ]
        .filter(Boolean)
        .join(" ");

      out.push({
        name,
        address: address || "OpenStreetMap 등록 피트니스",
        category: "헬스/피트니스",
        coord,
        distanceM: haversineM(near, coord),
        source: "osm",
        naverPlaceUrl: buildNaverPlaceUrl(name, address),
      });
    }

    out.sort((a, b) => (a.distanceM ?? 999999) - (b.distanceM ?? 999999));
    return out.slice(0, 8);
  } catch {
    return [];
  }
}

async function searchOsmNominatim(
  query: string,
  near?: LatLng,
  regionHint?: string
): Promise<PlaceCandidate[]> {
  const searchCandidates =
    regionHint && !query.includes(regionHint)
      ? [`${regionHint} ${query}`, query]
      : [query];

  const seen = new Set<string>();
  const out: PlaceCandidate[] = [];

  for (const q of searchCandidates) {
    try {
      const params = new URLSearchParams({
        format: "json",
        limit: "5",
        countrycodes: "kr",
        "accept-language": "ko",
        q,
      });
      if (near) {
        const d = 0.045;
        params.set(
          "viewbox",
          `${near.lng - d},${near.lat + d},${near.lng + d},${near.lat - d}`
        );
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3200);
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?${params.toString()}`,
        {
          headers: { "User-Agent": "GhostGym-GenRankContest/1.0" },
          signal: controller.signal,
        }
      );
      clearTimeout(timer);
      if (!res.ok) continue;

      const arr = await res.json();
      if (!Array.isArray(arr)) continue;

      for (const item of arr) {
        if (!item?.lat || !item?.lon) continue;
        const coord = {
          lat: Number(parseFloat(item.lat).toFixed(5)),
          lng: Number(parseFloat(item.lon).toFixed(5)),
        };
        const rawDisplay = String(item.display_name || "");
        const parts = rawDisplay.split(",").map((s: string) => s.trim()).filter(Boolean);
        const name = item.name || parts[0] || query;
        const address = parts.slice(1, 4).join(" ") || regionHint || "";
        const key = `${name}:${coord.lat.toFixed(4)}:${coord.lng.toFixed(4)}`;
        if (seen.has(key)) continue;
        seen.add(key);

        out.push({
          name,
          address,
          coord,
          distanceM: near ? haversineM(near, coord) : undefined,
          source: "osm",
          naverPlaceUrl: buildNaverPlaceUrl(name, address),
        });
      }
      if (out.length >= 4) break;
    } catch {
      // continue
    }
  }

  if (near) {
    out.sort((a, b) => (a.distanceM ?? 999999) - (b.distanceM ?? 999999));
  }
  return out.slice(0, 5);
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as ResolvePlaceBody;
    const mode = body.mode ?? "search";
    const near = body.near;
    const regionHint = (body.regionLabel ?? "").replace(/\(.*\)/g, "").trim();

    const hasTmap = Boolean(process.env.TMAP_APP_KEY?.trim());
    const hasNaverSearch = Boolean(
      process.env.NAVER_SEARCH_CLIENT_ID?.trim() &&
        process.env.NAVER_SEARCH_CLIENT_SECRET?.trim()
    );
    const hasKakao = Boolean(process.env.KAKAO_REST_API_KEY?.trim());
    const hasKoreanSearchApi = hasTmap || hasNaverSearch || hasKakao;

    // A) 주변 헬스장 자동 탐색 모드
    if (mode === "nearby") {
      if (!near) {
        return NextResponse.json(
          { error: "기준 출발지 좌표가 필요합니다." },
          { status: 400 }
        );
      }

      let candidates: PlaceCandidate[] = [];
      if (hasTmap) {
        candidates = await searchTmapPois("헬스장", near, true);
      }
      if (candidates.length === 0 && hasKakao) {
        candidates = await searchKakaoLocal("헬스장", near);
      }
      if (candidates.length === 0 && hasNaverSearch) {
        candidates = await searchNaverLocal(`${regionHint || ""} 헬스장`.trim(), near);
      }
      if (candidates.length === 0) {
        candidates = await searchOsmOverpassNearby(near);
      }

      return NextResponse.json({
        candidates,
        provider:
          candidates[0]?.source ??
          (hasTmap ? "tmap" : hasKakao ? "kakao" : hasNaverSearch ? "naver" : "osm"),
        hasKoreanSearchApi,
        hint: !hasKoreanSearchApi
          ? "현재 오픈 지도(OSM)로 검색 중입니다. 하단 API 설정에 TMAP / 네이버 지역 검색 / 카카오 REST 키를 넣으면 전국 동네 헬스장이 모두 검색됩니다."
          : null,
      });
    }

    // B) 키워드 검색 모드
    const rawQuery = (body.query ?? "").trim();
    if (!rawQuery || rawQuery.length < 2) {
      return NextResponse.json(
        { error: "헬스장 이름이나 주소를 2글자 이상 입력해 주세요." },
        { status: 400 }
      );
    }

    let candidates: PlaceCandidate[] = [];

    // 1순위: TMAP POI 통합 검색 (한국 전국 동네 헬스장 상호명 + 반경 거리순)
    if (hasTmap) {
      candidates = await searchTmapPois(rawQuery, near, false);
    }

    // 2순위: 네이버 지역 검색 API (네이버 지도 등록 상호명)
    if (candidates.length === 0 && hasNaverSearch) {
      candidates = await searchNaverLocal(rawQuery, near, regionHint);
    }

    // 3순위: 카카오 로컬 키워드 검색 API (내 집 반경 거리순)
    if (candidates.length === 0 && hasKakao) {
      candidates = await searchKakaoLocal(rawQuery, near);
    }

    // 4순위: OpenStreetMap Nominatim (다중 후보)
    if (candidates.length === 0) {
      candidates = await searchOsmNominatim(rawQuery, near, regionHint);
    }

    if (candidates.length === 0) {
      return NextResponse.json(
        {
          candidates: [],
          hasKoreanSearchApi,
          error: hasKoreanSearchApi
            ? `"${rawQuery}" 검색 결과가 없습니다. 지점명이나 도로명 주소로 다시 검색하거나 지도를 직접 클릭해 지정해 보세요.`
            : `"${rawQuery}" 상호명이 오픈 지도(OSM)에 등록되어 있지 않습니다. 지도를 직접 탭해 내 헬스장 위치를 찍거나, 하단 API 설정에서 TMAP / 네이버 지역 검색 / 카카오 로컬 키를 연결해 주세요.`,
        },
        { status: 404 }
      );
    }

    // 하위 호환(단일 필드) + 다중 candidates[] 함께 반환
    const top = candidates[0];
    return NextResponse.json({
      name: top.name,
      address: top.address,
      coord: top.coord,
      source: top.source,
      candidates,
      hasKoreanSearchApi,
      hint: !hasKoreanSearchApi
        ? "오픈 지도(OSM) 검색 결과입니다. 동네 소규모 헬스장까지 찾으려면 하단 API 설정에 TMAP / 네이버 지역 검색 / 카카오 로컬 키를 추가하거나 지도를 직접 탭해 주세요."
        : null,
    });
  } catch (error) {
    console.error("[/api/resolve-place] error:", error);
    return NextResponse.json(
      { error: "헬스장 위치 검색 중 오류가 발생했습니다." },
      { status: 500 }
    );
  }
}
