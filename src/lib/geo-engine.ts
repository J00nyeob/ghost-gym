import type { ElevationPoint, LatLng, WalkRouteMetrics } from "@/lib/types";

const EARTH_RADIUS_M = 6371000;

export function haversineM(a: LatLng, b: LatLng): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * 출발지(집/학교) ↔ 지하철역 직선 동선 대비 헬스장 우회 거리(m) 계산
 */
export function calculateDetourFromStationM(
  origin: LatLng,
  gym: LatLng,
  station?: LatLng
): number {
  if (!station) return 0;
  const direct = haversineM(origin, station);
  const viaGym = haversineM(origin, gym) + haversineM(gym, station);
  return Math.max(0, Math.round((viaGym - direct) * 1.15));
}

function samplePoints(coords: [number, number][], maxSamples = 12): [number, number][] {
  if (coords.length <= maxSamples) return coords;
  const sampled: [number, number][] = [];
  for (let i = 0; i < maxSamples; i++) {
    const idx = Math.round((i / (maxSamples - 1)) * (coords.length - 1));
    sampled.push(coords[idx]);
  }
  return sampled;
}

function interpolateLine(a: LatLng, b: LatLng, steps = 10): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    pts.push([a.lat + (b.lat - a.lat) * t, a.lng + (b.lng - a.lng) * t]);
  }
  return pts;
}

/**
 * 실제 도보 경로(OSRM) + 실제 지형 고도(Open-Meteo Elevation)를 결합해
 * 도보 거리, 소요시간, 누적 오르막, 최대 경사도, 고도 단면 배열을 반환합니다.
 * 외부 API 지연/장애 시 결정론적 지리 폴백으로 항상 정상 응답합니다.
 */
export async function computeWalkRouteMetrics(
  origin: LatLng,
  target: LatLng,
  station?: LatLng,
  fallbackBaseElevationM = 35
): Promise<WalkRouteMetrics> {
  let routeCoords: [number, number][] = interpolateLine(origin, target, 10);
  let distanceM = Math.round(haversineM(origin, target) * 1.24);
  let durationMin = Math.max(1, Math.round((distanceM / 76) * 10) / 10);
  let routeSource: "tmap" | "osrm" | "naver" | "estimated" = "estimated";

  // 1-a. TMAP 보행자 도보 경로 API (국내 골목·계단·횡단보도·육교 반영 최우선)
  const tmapKey = process.env.TMAP_APP_KEY?.trim();
  if (tmapKey) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);
      const res = await fetch(
        "https://apis.openapi.sk.com/tmap/routes/pedestrian?version=1",
        {
          method: "POST",
          headers: {
            appKey: tmapKey,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            startX: origin.lng,
            startY: origin.lat,
            endX: target.lng,
            endY: target.lat,
            startName: encodeURIComponent("출발지"),
            endName: encodeURIComponent("헬스장"),
            reqCoordType: "WGS84GEO",
            resCoordType: "WGS84GEO",
          }),
          signal: controller.signal,
        }
      );
      clearTimeout(timer);
      if (res.ok) {
        const json = await res.json();
        const features = Array.isArray(json?.features) ? json.features : [];
        const extracted: [number, number][] = [];
        let totalDist = 0;
        let totalSec = 0;
        for (const feat of features) {
          const props = feat?.properties;
          if (!totalDist && typeof props?.totalDistance === "number") {
            totalDist = props.totalDistance;
          }
          if (!totalSec && typeof props?.totalTime === "number") {
            totalSec = props.totalTime;
          }
          if (feat?.geometry?.type === "LineString" && Array.isArray(feat.geometry.coordinates)) {
            for (const pair of feat.geometry.coordinates) {
              if (Array.isArray(pair) && pair.length >= 2) {
                extracted.push([Number(pair[1]), Number(pair[0])]);
              }
            }
          }
        }
        if (extracted.length >= 2) {
          routeCoords = extracted;
          if (totalDist > 0) distanceM = Math.max(30, Math.round(totalDist));
          durationMin =
            totalSec > 0
              ? Math.max(1, Math.round((totalSec / 60) * 10) / 10)
              : Math.max(1, Math.round((distanceM / 76) * 10) / 10);
          routeSource = "tmap";
        }
      }
    } catch {
      // fallback to OSRM below
    }
  }

  // 1-b. OSRM 보행자 도보 경로 조회 (TMAP 미설정 또는 실패 시 폴백, 타임아웃 2.8초)
  if (routeSource === "estimated") {
    try {
      const osrmUrl = `https://routing.openstreetmap.de/routed-foot/route/v1/foot/${origin.lng},${origin.lat};${target.lng},${target.lat}?overview=full&geometries=geojson`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2800);
      const res = await fetch(osrmUrl, {
        signal: controller.signal,
        next: { revalidate: 86400 },
      });
      clearTimeout(timer);
      if (res.ok) {
        const json = await res.json();
        const first = json?.routes?.[0];
        if (first?.geometry?.coordinates?.length >= 2) {
          routeCoords = first.geometry.coordinates.map(
            ([lng, lat]: [number, number]) => [lat, lng] as [number, number]
          );
          distanceM = Math.max(30, Math.round(first.distance));
          // 한국 보행 속도(신호등 포함 약 75m/min)로 보정
          durationMin = Math.max(
            1,
            Math.round(Math.max(first.duration / 60, distanceM / 78) * 10) / 10
          );
          routeSource = "osrm";
        }
      }
    } catch {
      // fallback below
    }
  }

  // 1-c. 네이버 클라우드 Directions 5 API 보조 (TMAP & OSRM 실패 & 키 설정 시)
  const naverId = process.env.NEXT_PUBLIC_NAVER_MAP_CLIENT_ID?.trim();
  const naverSecret = process.env.NAVER_MAP_CLIENT_SECRET?.trim();
  if (routeSource === "estimated" && naverId && naverSecret) {
    try {
      const naverUrl = `https://maps.apigw.ntruss.com/map-direction/v1/driving?start=${origin.lng},${origin.lat}&goal=${target.lng},${target.lat}&option=trafast`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2500);
      const res = await fetch(naverUrl, {
        headers: {
          "X-NCP-APIGW-API-KEY-ID": naverId,
          "X-NCP-APIGW-API-KEY": naverSecret,
        },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        const json = await res.json();
        const best = json?.route?.trafast?.[0];
        if (best?.path?.length >= 2) {
          routeCoords = best.path.map(
            ([lng, lat]: [number, number]) => [lat, lng] as [number, number]
          );
          distanceM = Math.max(30, Math.round(best.summary?.distance ?? distanceM));
          durationMin = Math.max(1, Math.round((distanceM / 76) * 10) / 10);
          routeSource = "naver";
        }
      }
    } catch {
      // fallback already initialized
    }
  }

  // 2. Open-Meteo 실제 지형 고도(DEM) 샘플링 (타임아웃 2.8초)
  const sampled = samplePoints(routeCoords, 12);
  let elevations: number[] | null = null;
  let elevationSource: "open-meteo" | "estimated" = "estimated";

  try {
    const lats = sampled.map((p) => p[0].toFixed(5)).join(",");
    const lngs = sampled.map((p) => p[1].toFixed(5)).join(",");
    const elevUrl = `https://api.open-meteo.com/v1/elevation?latitude=${lats}&longitude=${lngs}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2800);
    const res = await fetch(elevUrl, {
      signal: controller.signal,
      next: { revalidate: 86400 * 7 },
    });
    clearTimeout(timer);
    if (res.ok) {
      const json = await res.json();
      if (Array.isArray(json?.elevation) && json.elevation.length === sampled.length) {
        elevations = json.elevation.map((v: number) => Math.round(v * 10) / 10);
        elevationSource = "open-meteo";
      }
    }
  } catch {
    // fallback below
  }

  if (!elevations) {
    // 좌표 기반 결정론적 지형 추정 폴백 (네트워크 차단 환경 대비)
    elevations = sampled.map(([lat, lng], idx) => {
      const wave =
        Math.sin(lat * 420 + lng * 310) * 6 +
        Math.cos(idx * 0.7 + lat * 120) * 4;
      return Math.round((fallbackBaseElevationM + wave) * 10) / 10;
    });
  }

  // 3. 고도 단면, 누적 오르막, 최대 경사도 계산
  const profile: ElevationPoint[] = [];
  let accDist = 0;
  let elevationGainM = 0;
  let elevationLossM = 0;
  let maxGradePct = 0;

  for (let i = 0; i < sampled.length; i++) {
    const [lat, lng] = sampled[i];
    const elev = elevations[i];
    let gradePct = 0;
    if (i > 0) {
      const segDist = Math.max(
        18,
        haversineM(
          { lat: sampled[i - 1][0], lng: sampled[i - 1][1] },
          { lat, lng }
        )
      );
      accDist += segDist;
      const diff = elev - elevations[i - 1];
      if (diff > 0) elevationGainM += diff;
      else elevationLossM += Math.abs(diff);
      gradePct = (diff / segDist) * 100;
      if (gradePct > maxGradePct) {
        maxGradePct = Math.min(22, gradePct);
      }
    }
    profile.push({
      distanceM: Math.round(accDist),
      elevationM: Math.round(elev * 10) / 10,
      gradePct: Math.round(gradePct * 10) / 10,
      lat,
      lng,
    });
  }

  const detourFromStationM = calculateDetourFromStationM(origin, target, station);

  return {
    distanceM,
    durationMin,
    elevationGainM: Math.round(elevationGainM),
    elevationLossM: Math.round(elevationLossM),
    maxGradePct: Math.round(maxGradePct * 10) / 10,
    detourFromStationM,
    profile,
    routeCoords,
    routeSource,
    elevationSource,
  };
}
