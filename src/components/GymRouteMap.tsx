"use client";

import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import { GhostSimulationResult, LatLng } from "@/lib/types";
import { getGhostStageByHp } from "@/lib/ghost-stages";

export interface ActiveRunnerPoint {
  lat: number;
  lng: number;
  hp: number;
  gradePct: number;
  progress: number;
}

interface Props {
  origin: LatLng;
  originLabel: string;
  stationCoord?: LatLng;
  stationLabel?: string;
  results: GhostSimulationResult[];
  selectedGymId: string;
  onSelectGym?: (id: string) => void;
  onMoveOrigin?: (coord: LatLng) => void;
  onPickGymCoord?: (coord: LatLng) => void;
  activeRunnerPoint?: ActiveRunnerPoint | null;
  hideSurvivalSpoiler?: boolean;
  showGyms?: boolean;
  compact?: boolean;
  hintText?: string;
  heightClass?: string;
}

declare global {
  interface Window {
    naver?: {
      maps: {
        Map: new (el: HTMLElement, opts: Record<string, unknown>) => NaverMapInstance;
        LatLng: new (lat: number, lng: number) => unknown;
        LatLngBounds: new () => { extend: (ll: unknown) => void };
        Marker: new (opts: Record<string, unknown>) => {
          setMap: (m: NaverMapInstance | null) => void;
          setPosition?: (ll: unknown) => void;
          setIcon?: (icon: Record<string, unknown>) => void;
          getPosition: () => { lat: () => number; lng: () => number };
        };
        Polyline: new (opts: Record<string, unknown>) => {
          setMap: (m: NaverMapInstance | null) => void;
        };
        Event: {
          addListener: (
            target: unknown,
            evt: string,
            cb: (e: { coord?: { lat: () => number; lng: () => number } }) => void
          ) => void;
        };
      };
    };
    navermap_authFailure?: () => void;
  }
}

interface NaverMapInstance {
  fitBounds: (bounds: unknown, opts?: Record<string, unknown>) => void;
  destroy?: () => void;
}

// 세션 중 네이버 지도 도메인 인증 실패 시 불필요한 재시도·크래시 방지
let naverAuthFailedInSession = false;

function buildGhostMarkerHtml(pt: ActiveRunnerPoint): string {
  const stage = getGhostStageByHp(pt.hp);
  let bubbleText = stage.mapBubble;
  if (pt.progress < 0.08) {
    bubbleText = "헬스장 출발!";
  } else if (pt.gradePct >= 4.5) {
    bubbleText = `오르막 +${pt.gradePct}% · 헥헥...`;
  } else if (pt.gradePct >= 2.5 && pt.hp < 70) {
    bubbleText = `경사 +${pt.gradePct}% · 힘들다`;
  }

  const size = stage.level >= 4 ? 54 : 58;
  const tilt = stage.level === 3 ? "rotate(8deg)" : stage.level >= 4 ? "rotate(-8deg)" : "rotate(0deg)";

  return `<div style="transform:translate(-50%,-78%);display:flex;flex-direction:column;align-items:center;pointer-events:none;white-space:nowrap;">
    <div style="margin-bottom:4px;background:rgba(11,13,17,0.92);border:1px solid ${stage.accent}88;color:#f5f7fa;font-size:11px;font-weight:700;padding:3px 10px;border-radius:999px;box-shadow:0 6px 18px rgba(0,0,0,0.55);display:flex;align-items:center;gap:5px;">
      <span style="width:6px;height:6px;border-radius:999px;background:${stage.accent};display:inline-block;"></span>
      <span>${bubbleText}</span>
    </div>
    <div style="position:relative;width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;">
      <span style="position:absolute;inset:4px;border-radius:999px;background:radial-gradient(circle, ${stage.glow} 0%, transparent 72%);"></span>
      <img src="${stage.imageSrc}" alt="${stage.title}" style="position:relative;width:${size}px;height:${size}px;object-fit:contain;opacity:${stage.opacity};transform:${tilt};filter:drop-shadow(0 6px 12px rgba(0,0,0,0.65));" />
    </div>
  </div>`;
}

export default function GymRouteMap({
  origin,
  originLabel,
  stationCoord,
  stationLabel,
  results,
  selectedGymId,
  onSelectGym,
  onMoveOrigin,
  onPickGymCoord,
  activeRunnerPoint,
  hideSurvivalSpoiler = false,
  showGyms = true,
  compact = false,
  hintText,
  heightClass = "h-[360px] sm:h-[440px]",
}: Props) {
  const naverContainerRef = useRef<HTMLDivElement | null>(null);
  const leafletContainerRef = useRef<HTMLDivElement | null>(null);
  const leafletMapRef = useRef<L.Map | null>(null);
  const leafletGroupRef = useRef<L.LayerGroup | null>(null);
  const leafletRunnerRef = useRef<L.Marker | null>(null);
  const naverMapRef = useRef<NaverMapInstance | null>(null);
  const naverOverlaysRef = useRef<{ setMap: (m: NaverMapInstance | null) => void }[]>([]);
  const naverRunnerRef = useRef<{
    setMap: (m: NaverMapInstance | null) => void;
    setPosition?: (ll: unknown) => void;
    setIcon?: (icon: Record<string, unknown>) => void;
  } | null>(null);

  const onMoveOriginRef = useRef(onMoveOrigin);
  const onPickGymCoordRef = useRef(onPickGymCoord);
  onMoveOriginRef.current = onMoveOrigin;
  onPickGymCoordRef.current = onPickGymCoord;

  const [naverClientId, setNaverClientId] = useState<string | null>(
    naverAuthFailedInSession
      ? null
      : process.env.NEXT_PUBLIC_NAVER_MAP_CLIENT_ID || null
  );
  const [mapEngine, setMapEngine] = useState<"naver" | "osm">(
    !naverAuthFailedInSession && process.env.NEXT_PUBLIC_NAVER_MAP_CLIENT_ID
      ? "naver"
      : "osm"
  );
  const [naverReady, setNaverReady] = useState(false);

  useEffect(() => {
    if (naverAuthFailedInSession || naverClientId) return;
    fetch("/api/local-key")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!naverAuthFailedInSession && d?.naverMapClientId) {
          setNaverClientId(d.naverMapClientId);
          setMapEngine("naver");
        }
      })
      .catch(() => {});
  }, [naverClientId]);

  useEffect(() => {
    if (mapEngine !== "naver" || !naverClientId || naverAuthFailedInSession) return;

    window.navermap_authFailure = () => {
      naverAuthFailedInSession = true;
      try {
        naverRunnerRef.current?.setMap(null);
      } catch {}
      naverRunnerRef.current = null;
      for (const ov of naverOverlaysRef.current) {
        try {
          ov.setMap(null);
        } catch {}
      }
      naverOverlaysRef.current = [];
      naverMapRef.current = null;
      setMapEngine("osm");
    };

    if (window.naver?.maps) {
      setNaverReady(true);
      return;
    }

    const scriptId = "naver-maps-sdk-v3";
    let script = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement("script");
      script.id = scriptId;
      script.src = `https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=${encodeURIComponent(
        naverClientId
      )}`;
      script.async = true;
      script.onload = () => {
        if (!naverAuthFailedInSession && window.naver?.maps) setNaverReady(true);
        else setMapEngine("osm");
      };
      script.onerror = () => {
        naverAuthFailedInSession = true;
        setMapEngine("osm");
      };
      document.head.appendChild(script);
    }
  }, [mapEngine, naverClientId]);

  // 1) 네이버 지도 기본 레이어
  useEffect(() => {
    if (
      mapEngine !== "naver" ||
      !naverReady ||
      !naverContainerRef.current ||
      !window.naver?.maps
    ) {
      return;
    }
    const nmaps = window.naver.maps;

    if (!naverMapRef.current) {
      const map = new nmaps.Map(naverContainerRef.current, {
        center: new nmaps.LatLng(origin.lat, origin.lng),
        zoom: 15,
        zoomControl: false,
        mapDataControl: false,
      });
      nmaps.Event.addListener(map, "click", (e) => {
        if (!e?.coord) return;
        const coord = {
          lat: Number(e.coord.lat().toFixed(5)),
          lng: Number(e.coord.lng().toFixed(5)),
        };
        if (onPickGymCoordRef.current) onPickGymCoordRef.current(coord);
        else if (onMoveOriginRef.current) onMoveOriginRef.current(coord);
      });
      naverMapRef.current = map;
    }

    const map = naverMapRef.current;
    for (const ov of naverOverlaysRef.current) ov.setMap(null);
    naverOverlaysRef.current = [];

    const bounds = new nmaps.LatLngBounds();
    const originLL = new nmaps.LatLng(origin.lat, origin.lng);
    bounds.extend(originLL);

    const originMarker = new nmaps.Marker({
      position: originLL,
      map,
      draggable: Boolean(onMoveOrigin),
      zIndex: 400,
      icon: {
        content: `<div style="display:flex;align-items:center;gap:6px;transform:translate(-50%,-50%);white-space:nowrap;">
          <span style="width:14px;height:14px;border-radius:999px;background:#f5f7fa;border:3px solid #0b0d11;box-shadow:0 0 0 4px rgba(245,247,250,0.22),0 4px 12px rgba(0,0,0,0.5);display:inline-block;"></span>
          <span style="background:rgba(11,13,17,0.92);color:#f5f7fa;border:1px solid rgba(255,255,255,0.22);font-size:11px;font-weight:700;padding:3px 10px;border-radius:999px;">${originLabel}</span>
        </div>`,
      },
    });
    if (onMoveOrigin) {
      nmaps.Event.addListener(originMarker, "dragend", () => {
        const p = originMarker.getPosition();
        onMoveOrigin({
          lat: Number(p.lat().toFixed(5)),
          lng: Number(p.lng().toFixed(5)),
        });
      });
    }
    naverOverlaysRef.current.push(originMarker);

    if (stationCoord && !compact) {
      const stLL = new nmaps.LatLng(stationCoord.lat, stationCoord.lng);
      bounds.extend(stLL);
      const stMarker = new nmaps.Marker({
        position: stLL,
        map,
        icon: {
          content: `<div style="transform:translate(-50%,-50%);white-space:nowrap;background:rgba(19,22,29,0.88);border:1px solid rgba(255,255,255,0.12);color:#9aa3b2;font-size:10px;font-weight:600;padding:2px 8px;border-radius:999px;">역 · ${stationLabel || "하교역"}</div>`,
        },
      });
      naverOverlaysRef.current.push(stMarker);
    }

    const selected = results.find((r) => r.gym.id === selectedGymId) ?? results[0];
    if (showGyms && selected?.route.routeCoords?.length && !hideSurvivalSpoiler) {
      const isDanger = selected.survivalRatePct < 55;
      const routeLine = new nmaps.Polyline({
        map,
        path: selected.route.routeCoords.map(([la, ln]) => new nmaps.LatLng(la, ln)),
        strokeColor: isDanger ? "#ff5a36" : "#2ee59d",
        strokeOpacity: 0.92,
        strokeWeight: 4.5,
      });
      naverOverlaysRef.current.push(routeLine);
      for (const [la, ln] of selected.route.routeCoords) {
        bounds.extend(new nmaps.LatLng(la, ln));
      }
    }

    const displayResults = !showGyms ? [] : compact && selected ? [selected] : results;
    for (const r of displayResults) {
      const gLL = new nmaps.LatLng(r.gym.coord.lat, r.gym.coord.lng);
      bounds.extend(gLL);
      const isSel = r.gym.id === selected?.gym.id;
      const isCustom = r.gym.rank === 0;
      const isSafe = r.survivalRatePct >= 55;
      const dot = isCustom
        ? "#2ee59d"
        : hideSurvivalSpoiler
          ? "#9aa3b2"
          : isSafe
            ? "#2ee59d"
            : "#ff5a36";
      const label = isCustom ? `내 헬스장 · ${r.gym.name}` : `AI #${r.gym.rank}`;

      const m = new nmaps.Marker({
        position: gLL,
        map,
        zIndex: isSel ? 500 : 120,
        icon: {
          content: `<button style="transform:translate(-50%,-50%) scale(${isSel ? 1.08 : 0.96});cursor:pointer;display:flex;align-items:center;gap:5px;background:${isSel ? "#f5f7fa" : "rgba(19,22,29,0.92)"};color:${isSel ? "#0b0d11" : "#f5f7fa"};border:1px solid ${isSel ? "#f5f7fa" : "rgba(255,255,255,0.16)"};padding:5px 10px;border-radius:999px;font-size:11px;font-weight:700;white-space:nowrap;box-shadow:0 6px 20px rgba(0,0,0,0.48);">
            <span style="width:7px;height:7px;border-radius:999px;background:${dot};display:inline-block;"></span>
            <span>${label}</span>
            ${hideSurvivalSpoiler ? "" : `<span style="opacity:0.75;">${r.survivalRatePct}%</span>`}
          </button>`,
        },
      });
      if (onSelectGym) {
        nmaps.Event.addListener(m, "click", () => onSelectGym(r.gym.id));
      }
      naverOverlaysRef.current.push(m);
    }

    if (displayResults.length > 0 || (stationCoord && !compact)) {
      map.fitBounds(bounds, { top: 56, right: 56, bottom: 56, left: 56 });
    }
  }, [
    mapEngine,
    naverReady,
    origin,
    originLabel,
    stationCoord,
    stationLabel,
    results,
    selectedGymId,
    hideSurvivalSpoiler,
    showGyms,
    compact,
  ]);

  // 2) 다크 한글 OSM (Leaflet) 기본 레이어
  useEffect(() => {
    if (mapEngine !== "osm" || !leafletContainerRef.current) return;

    if (!leafletMapRef.current) {
      const map = L.map(leafletContainerRef.current, {
        center: [origin.lat, origin.lng],
        zoom: 15,
        zoomControl: false,
      });

      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap",
        maxZoom: 19,
      }).addTo(map);

      map.on("click", (e: L.LeafletMouseEvent) => {
        const coord = {
          lat: Number(e.latlng.lat.toFixed(5)),
          lng: Number(e.latlng.lng.toFixed(5)),
        };
        if (onPickGymCoordRef.current) onPickGymCoordRef.current(coord);
        else if (onMoveOriginRef.current) onMoveOriginRef.current(coord);
      });

      leafletMapRef.current = map;
      leafletGroupRef.current = L.layerGroup().addTo(map);
    }

    const map = leafletMapRef.current;
    const group = leafletGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const boundsPoints: [number, number][] = [[origin.lat, origin.lng]];

    const originIcon = L.divIcon({
      className: "ghost-origin-marker",
      html: `<div style="display:flex;align-items:center;gap:6px;transform:translate(-50%,-50%);white-space:nowrap;">
        <span style="width:14px;height:14px;border-radius:999px;background:#f5f7fa;border:3px solid #0b0d11;box-shadow:0 0 0 4px rgba(245,247,250,0.22),0 4px 12px rgba(0,0,0,0.5);display:inline-block;"></span>
        <span style="background:rgba(11,13,17,0.92);color:#f5f7fa;border:1px solid rgba(255,255,255,0.22);font-size:11px;font-weight:700;padding:3px 10px;border-radius:999px;">${originLabel}</span>
      </div>`,
      iconSize: [0, 0],
    });
    const originMarker = L.marker([origin.lat, origin.lng], {
      icon: originIcon,
      draggable: Boolean(onMoveOrigin),
      zIndexOffset: 400,
    }).addTo(group);

    if (onMoveOrigin) {
      originMarker.on("dragend", () => {
        const pos = originMarker.getLatLng();
        onMoveOrigin({
          lat: Number(pos.lat.toFixed(5)),
          lng: Number(pos.lng.toFixed(5)),
        });
      });
    }

    if (stationCoord && !compact) {
      boundsPoints.push([stationCoord.lat, stationCoord.lng]);
      const stationIcon = L.divIcon({
        className: "ghost-station-marker",
        html: `<div style="transform:translate(-50%,-50%);white-space:nowrap;background:rgba(19,22,29,0.88);border:1px solid rgba(255,255,255,0.12);color:#9aa3b2;font-size:10px;font-weight:600;padding:2px 8px;border-radius:999px;">역 · ${stationLabel || "하교역"}</div>`,
        iconSize: [0, 0],
      });
      L.marker([stationCoord.lat, stationCoord.lng], {
        icon: stationIcon,
        interactive: false,
      }).addTo(group);
    }

    const selected = results.find((r) => r.gym.id === selectedGymId) ?? results[0];
    if (showGyms && selected?.route.routeCoords?.length && !hideSurvivalSpoiler) {
      const isDanger = selected.survivalRatePct < 55;
      L.polyline(selected.route.routeCoords, {
        color: isDanger ? "#ff5a36" : "#2ee59d",
        weight: 4.5,
        opacity: 0.92,
      }).addTo(group);
      for (const pt of selected.route.routeCoords) {
        boundsPoints.push(pt);
      }
    }

    const displayResults = !showGyms ? [] : compact && selected ? [selected] : results;
    for (const r of displayResults) {
      boundsPoints.push([r.gym.coord.lat, r.gym.coord.lng]);
      const isSel = r.gym.id === selected?.gym.id;
      const isCustom = r.gym.rank === 0;
      const isSafe = r.survivalRatePct >= 55;
      const dot = isCustom
        ? "#2ee59d"
        : hideSurvivalSpoiler
          ? "#9aa3b2"
          : isSafe
            ? "#2ee59d"
            : "#ff5a36";
      const label = isCustom ? `내 헬스장 · ${r.gym.name}` : `AI #${r.gym.rank}`;

      const gymIcon = L.divIcon({
        className: "ghost-gym-marker",
        html: `<button style="transform:translate(-50%,-50%) scale(${isSel ? 1.08 : 0.96});cursor:pointer;display:flex;align-items:center;gap:5px;background:${isSel ? "#f5f7fa" : "rgba(19,22,29,0.92)"};color:${isSel ? "#0b0d11" : "#f5f7fa"};border:1px solid ${isSel ? "#f5f7fa" : "rgba(255,255,255,0.16)"};padding:5px 10px;border-radius:999px;font-size:11px;font-weight:700;white-space:nowrap;box-shadow:0 6px 20px rgba(0,0,0,0.48);">
          <span style="width:7px;height:7px;border-radius:999px;background:${dot};display:inline-block;"></span>
          <span>${label}</span>
          ${hideSurvivalSpoiler ? "" : `<span style="opacity:0.75;">${r.survivalRatePct}%</span>`}
        </button>`,
        iconSize: [0, 0],
      });

      const marker = L.marker([r.gym.coord.lat, r.gym.coord.lng], {
        icon: gymIcon,
        zIndexOffset: isSel ? 500 : 120,
      }).addTo(group);

      if (onSelectGym) {
        marker.on("click", () => onSelectGym(r.gym.id));
      }
    }

    if (boundsPoints.length >= 2) {
      map.fitBounds(L.latLngBounds(boundsPoints), {
        padding: compact ? [64, 54] : [56, 56],
        maxZoom: 16,
      });
    } else {
      map.setView([origin.lat, origin.lng], 16);
    }
  }, [
    mapEngine,
    origin,
    originLabel,
    stationCoord,
    stationLabel,
    results,
    selectedGymId,
    hideSurvivalSpoiler,
    showGyms,
    compact,
  ]);

  // 3) 지도 위 실시간 5단계 블렌더 3D 유령 마커 + 급경사 말풍선 동기화
  useEffect(() => {
    if (!activeRunnerPoint) {
      if (leafletRunnerRef.current) {
        leafletRunnerRef.current.remove();
        leafletRunnerRef.current = null;
      }
      if (naverRunnerRef.current) {
        naverRunnerRef.current.setMap(null);
        naverRunnerRef.current = null;
      }
      return;
    }

    const html = buildGhostMarkerHtml(activeRunnerPoint);

    if (mapEngine === "osm" && leafletMapRef.current) {
      const icon = L.divIcon({
        className: "live-ghost-map-marker",
        html,
        iconSize: [0, 0],
      });
      if (!leafletRunnerRef.current) {
        leafletRunnerRef.current = L.marker(
          [activeRunnerPoint.lat, activeRunnerPoint.lng],
          { icon, zIndexOffset: 950, interactive: false }
        ).addTo(leafletMapRef.current);
      } else {
        leafletRunnerRef.current.setLatLng([
          activeRunnerPoint.lat,
          activeRunnerPoint.lng,
        ]);
        leafletRunnerRef.current.setIcon(icon);
      }
    } else if (mapEngine === "naver" && naverMapRef.current && window.naver?.maps) {
      const nmaps = window.naver.maps;
      const ll = new nmaps.LatLng(activeRunnerPoint.lat, activeRunnerPoint.lng);
      if (!naverRunnerRef.current) {
        naverRunnerRef.current = new nmaps.Marker({
          position: ll,
          map: naverMapRef.current,
          zIndex: 950,
          icon: { content: html },
        });
      } else {
        naverRunnerRef.current.setPosition?.(ll);
        naverRunnerRef.current.setIcon?.({ content: html });
      }
    }
  }, [activeRunnerPoint, mapEngine]);

  useEffect(() => {
    return () => {
      try {
        leafletRunnerRef.current?.remove();
      } catch {}
      leafletRunnerRef.current = null;
      try {
        leafletMapRef.current?.remove();
      } catch {}
      leafletMapRef.current = null;
      try {
        naverRunnerRef.current?.setMap(null);
      } catch {}
      naverRunnerRef.current = null;
      for (const ov of naverOverlaysRef.current) {
        try {
          ov.setMap(null);
        } catch {}
      }
      naverOverlaysRef.current = [];
      try {
        naverMapRef.current?.destroy?.();
      } catch {}
      naverMapRef.current = null;
    };
  }, []);

  return (
    <div
      className={`relative w-full ${heightClass} rounded-[26px] overflow-hidden border border-white/[0.08] bg-[#0e1117]`}
    >
      {mapEngine === "naver" ? (
        <div ref={naverContainerRef} className="w-full h-full naver-map-dark" />
      ) : (
        <div ref={leafletContainerRef} className="w-full h-full dark-osm-tiles" />
      )}

      {!compact && (hintText || onMoveOrigin || onPickGymCoord) && (
        <div className="absolute bottom-3.5 left-3.5 z-[400] bg-[#0b0d11]/82 backdrop-blur-xl border border-white/[0.1] px-3.5 py-2 rounded-full text-[11px] text-[#cfd6e3] flex items-center gap-2 shadow-lg">
          <span className="w-2 h-2 rounded-full bg-[#f5f7fa]" />
          <span>
            {hintText ||
              (onPickGymCoord
                ? "AI 추천 핀을 누르거나, 지도를 탭해 내 헬스장 위치를 직접 찍으세요"
                : "지도를 탭하거나 흰색 핀을 끌어 내 집 위치를 맞추세요")}
          </span>
        </div>
      )}

      <div className="absolute top-3.5 right-3.5 z-[400] bg-[#0b0d11]/78 backdrop-blur-xl border border-white/[0.1] px-2.5 py-1 rounded-full text-[10px] font-medium tracking-wide text-[#9aa3b2]">
        {mapEngine === "naver" ? "Naver Map" : "Live Elevation Map"}
      </div>
    </div>
  );
}
