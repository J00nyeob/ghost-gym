"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  CalendarPlus,
  Check,
  Compass,
  Copy,
  Download,
  Dumbbell,
  ExternalLink,
  Home,
  Link2,
  Loader2,
  LocateFixed,
  Lock,
  MapPin,
  Navigation,
  Search,
  Sparkles,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { CAMPUS_PRESETS } from "@/data/campuses";
import { ApiStateNotice } from "@/components/ApiStateNotice";
import { GhostCharacterStage } from "@/components/GhostCharacterStage";
import { GymComparePanel } from "@/components/GymComparePanel";
import type { ActiveRunnerPoint } from "@/components/GymRouteMap";
import { HealthMatePanel } from "@/components/HealthMatePanel";
import { HomeEvidenceBoard } from "@/components/HomeEvidenceBoard";
import { LocalApiKeyModal } from "@/components/LocalApiKeyModal";
import { SavedWatchlistPanel } from "@/components/SavedWatchlistPanel";
import { downloadGhostReminderIcs } from "@/lib/calendar-ics";
import {
  buildGenRankCategoryUrl,
  buildGenRankEntityUrl,
  buildGenRankRegionUrl,
} from "@/lib/genrank-links";
import { GHOST_STAGES, getGhostStageByHp } from "@/lib/ghost-stages";
import { downloadReceiptPng, getDonationInsight } from "@/lib/receipt-card";
import {
  buildWatchlistItem,
  loadWatchlist,
  makeWatchlistId,
  removeWatchlistItem,
  toggleWatchlistItem,
} from "@/lib/watchlist";
import {
  CampusPreset,
  FITNESS_CATEGORY_META,
  FitnessCategoryKey,
  GenRankRegionDataset,
  GenRankStatusResponse,
  GhostSimulationResult,
  HomeBenchmarkReport,
  HomeBenchmarkRow,
  LatLng,
  ResolvedLocationResult,
  SavedWatchlistItem,
} from "@/lib/types";

const GymRouteMap = dynamic(() => import("@/components/GymRouteMap"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-[360px] sm:h-[420px] rounded-[26px] border border-white/[0.07] bg-[#13161d] flex items-center justify-center text-xs text-[#646e80]">
      지도를 불러오는 중...
    </div>
  ),
});

interface CustomGymState {
  name: string;
  coord: LatLng;
  address?: string;
}

interface PlaceCandidate {
  name: string;
  address: string;
  category?: string;
  coord: LatLng;
  distanceM?: number;
  source: "tmap" | "naver" | "kakao" | "osm";
  naverPlaceUrl: string;
}

const FEE_PRESETS_BY_CATEGORY: Record<FitnessCategoryKey, number[]> = {
  "services-fitness-gyms": [40000, 65000, 90000, 120000],
  "services-fitness-pt": [200000, 320000, 450000, 600000],
  "services-fitness-yoga": [100000, 150000, 200000, 260000],
};

interface Props {
  initialCampus: CampusPreset;
  initialDataset: GenRankRegionDataset;
  initialResults: GhostSimulationResult[];
  benchmarkReport?: HomeBenchmarkReport;
}

const CATEGORIES: FitnessCategoryKey[] = [
  "services-fitness-gyms",
  "services-fitness-pt",
  "services-fitness-yoga",
];

// 첫 진입 시 과도한 버튼 나열을 덜어낸 대표 5개 칩
const FEATURED_SLUGS = [
  "anam-korea",
  "sinchon-yonsei",
  "gwanak-snu",
  "seongsu-hanyang",
  "gangnam-yeoksam",
];

function buildNaverWalkUrl(
  origin: LatLng,
  originLabel: string,
  dest: LatLng,
  destLabel: string
): string {
  const params = new URLSearchParams({
    slng: String(origin.lng),
    slat: String(origin.lat),
    stext: originLabel,
    elng: String(dest.lng),
    elat: String(dest.lat),
    etext: destLabel,
    menu: "route",
    pathType: "3", // 네이버 지도 도보 길찾기
  });
  return `https://map.naver.com/index.nhn?${params.toString()}`;
}

export function GhostGymWorkbench({
  initialCampus,
  initialDataset,
  initialResults,
  benchmarkReport,
}: Props) {
  // 4단계 직관 게이트 흐름:
  // 1(내 집 설정) -> 2(내 헬스장 설정) -> 3(유령 언덕 체험) -> 4(기부금 영수증 & AI 맹점)
  // 다음 단계는 미리 눌러 스포일러할 수 없도록 엄격히 잠금 제어
  const [stage, setStage] = useState<1 | 2 | 3 | 4>(1);
  const [homeConfirmed, setHomeConfirmed] = useState<boolean>(false);
  const [walkCompleted, setWalkCompleted] = useState<boolean>(false);
  const [walkProgress, setWalkProgress] = useState<number>(0);

  const [activeCampusSlug, setActiveCampusSlug] = useState<string | null>(null);
  const [regionKey, setRegionKey] = useState<string>(initialCampus.regionKey);
  const [stationCoord, setStationCoord] = useState<LatLng | undefined>(
    initialCampus.stationCoord
  );
  const [stationLabel, setStationLabel] = useState<string | undefined>(
    initialCampus.subwayStation
  );
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const [resolvedMode, setResolvedMode] = useState<string | null>(null);

  const [categoryKey, setCategoryKey] = useState<FitnessCategoryKey>(
    initialDataset.categoryKey ?? "services-fitness-gyms"
  );
  const [dataset, setDataset] = useState<GenRankRegionDataset>(initialDataset);
  const [results, setResults] = useState<GhostSimulationResult[]>(initialResults);
  const [origin, setOrigin] = useState<LatLng>(initialCampus.campusCenter);
  const [originLabel, setOriginLabel] = useState<string>(initialCampus.shortName);
  const [selectedGymId, setSelectedGymId] = useState<string>(
    initialResults[0]?.gym.id ?? ""
  );

  // Step 1 내 집 검색
  const [searchInput, setSearchInput] = useState<string>("");
  const [resolvingLocation, setResolvingLocation] = useState<boolean>(false);

  // Step 2 내 헬스장 직접 검색 / 주변 탐색 / 지도 지정
  const [customGym, setCustomGym] = useState<CustomGymState | null>(null);
  const [gymSearchInput, setGymSearchInput] = useState<string>("");
  const [resolvingGym, setResolvingGym] = useState<boolean>(false);
  const [loadingNearbyGyms, setLoadingNearbyGyms] = useState<boolean>(false);
  const [placeCandidates, setPlaceCandidates] = useState<PlaceCandidate[]>([]);
  const [placeSearchHint, setPlaceSearchHint] = useState<string | null>(null);
  const [gymSearchNote, setGymSearchNote] = useState<string | null>(null);
  const [savingReceipt, setSavingReceipt] = useState<boolean>(false);
  const [savedReceipt, setSavedReceipt] = useState<boolean>(false);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [isSharedView, setIsSharedView] = useState<boolean>(false);
  const sharedInitRef = useRef<boolean>(false);

  // 회비 조건 (통상 평균 시세 기본값 + 사용자가 직접 실제 회비 입력 시 투명 표기)
  const [monthlyFee, setMonthlyFee] = useState<number>(65000);
  const [feeInputMan, setFeeInputMan] = useState<string>("6.5");
  const [isCustomFee, setIsCustomFee] = useState<boolean>(false);
  const [months, setMonths] = useState<number>(6);
  const [weeklyGoal] = useState<number>(4);
  const [prefersEvening, setPrefersEvening] = useState<boolean>(true);
  const [rainSensitive, setRainSensitive] = useState<boolean>(true);

  const [activeRunnerPoint, setActiveRunnerPoint] =
    useState<ActiveRunnerPoint | null>(null);

  const [loading, setLoading] = useState<boolean>(false);
  const [slowLoading, setSlowLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
  const [watchlist, setWatchlist] = useState<SavedWatchlistItem[]>([]);
  const [watchlistOpen, setWatchlistOpen] = useState<boolean>(false);
  const [genrankStatus, setGenrankStatus] =
    useState<GenRankStatusResponse | null>(null);
  const [compareAltId, setCompareAltId] = useState<string>("");
  const [mateInviteState, setMateInviteState] = useState<{
    friendLabel?: string;
    friendCoord?: LatLng;
    autoRun?: boolean;
  }>({});
  const lastRetryRef = useRef<(() => void) | null>(null);

  const startSectionRef = useRef<HTMLElement | null>(null);
  const flowTopRef = useRef<HTMLDivElement | null>(null);
  const mateSectionRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setWatchlist(loadWatchlist());
    fetch("/api/genrank-status")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: GenRankStatusResponse | null) => {
        if (d?.latestWeek) setGenrankStatus(d);
      })
      .catch(() => {});
  }, []);

  const featuredCampuses = useMemo(
    () =>
      FEATURED_SLUGS.map((slug) =>
        CAMPUS_PRESETS.find((c) => c.slug === slug)
      ).filter(Boolean) as CampusPreset[],
    []
  );

  const scrollToStart = () => {
    startSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const scrollToFlowTop = () => {
    flowTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const runSimulation = useCallback(
    async (params: {
      nextRegionKey?: string;
      nextCategory?: FitnessCategoryKey;
      nextOrigin?: LatLng;
      nextOriginLabel?: string;
      nextStationCoord?: LatLng;
      nextStationLabel?: string;
      nextMonthlyFee?: number;
      nextMonths?: number;
      nextEvening?: boolean;
      nextRain?: boolean;
      nextCustomGym?: CustomGymState | null;
      preferGymId?: string;
    }) => {
      const targetRegionKey = params.nextRegionKey ?? regionKey;
      const targetCategory = params.nextCategory ?? categoryKey;
      const targetOrigin = params.nextOrigin ?? origin;
      const targetLabel = params.nextOriginLabel ?? originLabel;
      const targetStationCoord = params.nextStationCoord ?? stationCoord;
      const targetStationLabel = params.nextStationLabel ?? stationLabel;
      const targetCustomGym =
        params.nextCustomGym !== undefined ? params.nextCustomGym : customGym;

      setLoading(true);
      setSlowLoading(false);
      setErrorMsg(null);
      lastRetryRef.current = () => {
        void runSimulation(params);
      };
      const slowTimer = setTimeout(() => setSlowLoading(true), 2500);

      try {
        const res = await fetch("/api/simulate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            regionKey: targetRegionKey,
            categoryKey: targetCategory,
            origin: targetOrigin,
            originLabel: targetLabel,
            stationCoord: targetStationCoord,
            stationLabel: targetStationLabel,
            monthlyFee: params.nextMonthlyFee ?? monthlyFee,
            months: params.nextMonths ?? months,
            weeklyGoal,
            prefersEvening: params.nextEvening ?? prefersEvening,
            rainSensitive: params.nextRain ?? rainSensitive,
            customGym: targetCustomGym ?? undefined,
          }),
        });

        const data = await res.json();
        if (!res.ok || data.error) {
          setErrorMsg(data.error || "경로 검산에 실패했습니다.");
          return;
        }
        setDataset(data.dataset);
        setResults(data.results);
        if (data.results.length > 0) {
          if (
            params.preferGymId &&
            data.results.some((r: GhostSimulationResult) => r.gym.id === params.preferGymId)
          ) {
            setSelectedGymId(params.preferGymId);
          } else {
            setSelectedGymId((prev) =>
              data.results.some((r: GhostSimulationResult) => r.gym.id === prev)
                ? prev
                : data.results[0].gym.id
            );
          }
        }
      } catch {
        setErrorMsg("네트워크 연결이 불안정합니다. 잠시 후 다시 시도해 주세요.");
      } finally {
        clearTimeout(slowTimer);
        setLoading(false);
        setSlowLoading(false);
      }
    },
    [
      regionKey,
      categoryKey,
      origin,
      originLabel,
      stationCoord,
      stationLabel,
      monthlyFee,
      months,
      weeklyGoal,
      prefersEvening,
      rainSensitive,
      customGym,
    ]
  );

  // ==================== STEP 1 핸들러 (내 집 설정) ====================
  const handleSelectCampus = async (next: CampusPreset) => {
    setActiveCampusSlug(next.slug);
    setRegionKey(next.regionKey);
    setOrigin(next.campusCenter);
    setOriginLabel(next.shortName);
    setStationCoord(next.stationCoord);
    setStationLabel(next.subwayStation);
    setLocationNotice(next.adjacentNotice ?? null);
    setResolvedMode(`${next.regionLabel} 실측 데이터 연결`);
    setHomeConfirmed(true);
    setCustomGym(null);
    setGymSearchNote(null);
    setWalkCompleted(false);
    setSelectedGymId("");
    await runSimulation({
      nextRegionKey: next.regionKey,
      nextOrigin: next.campusCenter,
      nextOriginLabel: next.shortName,
      nextStationCoord: next.stationCoord,
      nextStationLabel: next.subwayStation,
      nextCustomGym: null,
    });
  };

  const handleSearchHome = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchInput.trim();
    if (!q) return;

    setResolvingLocation(true);
    setErrorMsg(null);

    try {
      const res = await fetch("/api/resolve-location", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: q }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        setErrorMsg(data.error || "위치를 찾지 못했습니다.");
        return;
      }

      const resolved = data as ResolvedLocationResult;
      setActiveCampusSlug(null);
      setRegionKey(resolved.regionKey);
      setOrigin(resolved.origin);
      setOriginLabel(resolved.originLabel);
      setStationCoord(resolved.stationCoord);
      setStationLabel(resolved.stationLabel);
      setLocationNotice(resolved.notice ?? null);
      setResolvedMode(
        resolved.resolvedBy === "gemini+geo"
          ? `LLM 권역 매칭 · ${resolved.regionLabel}`
          : `전국 69개 권역 자동 매칭 · ${resolved.regionLabel}`
      );
      setHomeConfirmed(true);
      setCustomGym(null);
      setGymSearchNote(null);
      setWalkCompleted(false);
      setSelectedGymId("");

      await runSimulation({
        nextRegionKey: resolved.regionKey,
        nextOrigin: resolved.origin,
        nextOriginLabel: resolved.originLabel,
        nextStationCoord: resolved.stationCoord,
        nextStationLabel: resolved.stationLabel,
        nextCustomGym: null,
      });
    } catch {
      setErrorMsg("위치 검색 중 오류가 발생했습니다.");
    } finally {
      setResolvingLocation(false);
    }
  };

  const handleMoveOrigin = (coord: LatLng) => {
    setOrigin(coord);
    setOriginLabel("지정한 내 집");
    setHomeConfirmed(true);
    setWalkCompleted(false);
    runSimulation({
      nextOrigin: coord,
      nextOriginLabel: "지정한 내 집",
    });
  };

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setErrorMsg("브라우저에서 위치 확인을 지원하지 않습니다.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coord = {
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
        };
        setOrigin(coord);
        setOriginLabel("내 현재 위치");
        setHomeConfirmed(true);
        setWalkCompleted(false);
        runSimulation({ nextOrigin: coord, nextOriginLabel: "내 현재 위치" });
      },
      () =>
        setErrorMsg(
          "위치 권한이 거부되었습니다. 검색창에 동네나 역 이름을 입력해 주세요."
        ),
      { timeout: 5000 }
    );
  };

  const handleConfirmHome = () => {
    if (!results.length) return;
    setHomeConfirmed(true);
    setStage(2);
    setTimeout(scrollToFlowTop, 40);
  };

  // ==================== STEP 2 핸들러 (내 헬스장 설정 & 투명 회비 입력) ====================
  const handleSelectCategory = (nextCat: FitnessCategoryKey) => {
    const defaultFee = FITNESS_CATEGORY_META[nextCat].defaultFee;
    setCategoryKey(nextCat);
    setMonthlyFee(defaultFee);
    setFeeInputMan((defaultFee / 10000).toFixed(1).replace(/\.0$/, ""));
    setIsCustomFee(false);
    setSelectedGymId("");
    runSimulation({
      nextCategory: nextCat,
      nextMonthlyFee: defaultFee,
    });
  };

  const applyMonthlyFee = (won: number, custom: boolean) => {
    const clamped = Math.max(10000, Math.min(1000000, Math.round(won / 1000) * 1000));
    setMonthlyFee(clamped);
    setFeeInputMan((clamped / 10000).toFixed(1).replace(/\.0$/, ""));
    setIsCustomFee(custom);
    runSimulation({ nextMonthlyFee: clamped });
  };

  const handleSelectPlaceCandidate = async (candidate: PlaceCandidate) => {
    const nextCustom: CustomGymState = {
      name: candidate.name,
      coord: candidate.coord,
      address: candidate.address,
    };
    setCustomGym(nextCustom);
    setPlaceCandidates([]);
    setGymSearchNote(
      `"${candidate.name}"(${candidate.source === "tmap" ? "TMAP" : candidate.source === "naver" ? "네이버 지도" : candidate.source === "kakao" ? "카카오맵" : "지도"})을 내 헬스장으로 지정했습니다.`
    );
    await runSimulation({
      nextCustomGym: nextCustom,
      preferGymId: "custom-user-gym",
    });
  };

  const handleSearchCustomGym = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = gymSearchInput.trim();
    if (!q) return;

    setResolvingGym(true);
    setErrorMsg(null);
    setGymSearchNote(null);
    setPlaceSearchHint(null);

    try {
      const res = await fetch("/api/resolve-place", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "search",
          query: q,
          near: origin,
          regionLabel: dataset.regionLabel,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        setPlaceCandidates([]);
        setErrorMsg(
          data.error ||
            "헬스장 주소를 찾지 못했습니다. 지도에서 직접 헬스장 위치를 탭해 지정할 수 있어요."
        );
        return;
      }

      const list: PlaceCandidate[] = Array.isArray(data.candidates)
        ? data.candidates
        : [];
      setPlaceSearchHint(data.hint ?? null);

      if (list.length === 1) {
        await handleSelectPlaceCandidate(list[0]);
      } else if (list.length > 1) {
        setPlaceCandidates(list);
      } else if (data.coord) {
        await handleSelectPlaceCandidate({
          name: data.name || q,
          address: data.address || dataset.regionLabel,
          coord: data.coord,
          source: data.source || "osm",
          naverPlaceUrl: `https://map.naver.com/p/search/${encodeURIComponent(data.name || q)}`,
        });
      }
    } catch {
      setErrorMsg("헬스장 검색 중 오류가 발생했습니다.");
    } finally {
      setResolvingGym(false);
    }
  };

  const handleFindNearbyGyms = async () => {
    setLoadingNearbyGyms(true);
    setErrorMsg(null);
    setPlaceSearchHint(null);

    try {
      const res = await fetch("/api/resolve-place", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "nearby",
          near: origin,
          regionLabel: dataset.regionLabel,
        }),
      });
      const data = await res.json();
      const list: PlaceCandidate[] = Array.isArray(data.candidates)
        ? data.candidates
        : [];
      setPlaceSearchHint(data.hint ?? null);
      if (list.length === 0) {
        setErrorMsg(
          "현재 오픈 지도(OSM)에 주변 등록 헬스장이 없습니다. 검색창에 입력하거나 지도를 직접 탭해 위치를 찍어 주세요."
        );
        return;
      }
      setPlaceCandidates(list);
    } catch {
      setErrorMsg("주변 헬스장 탐색 중 오류가 발생했습니다.");
    } finally {
      setLoadingNearbyGyms(false);
    }
  };

  const handlePickGymOnMap = async (coord: LatLng) => {
    const nextName =
      gymSearchInput.trim() || customGym?.name || "지도에 찍은 내 헬스장";
    const nextCustom: CustomGymState = {
      name: nextName,
      coord,
      address: `지도 직접 지정 (${coord.lat.toFixed(4)}, ${coord.lng.toFixed(4)})`,
    };
    setCustomGym(nextCustom);
    setPlaceCandidates([]);
    setGymSearchNote(`지도에 찍은 위치를 "${nextName}"으로 설정했습니다.`);
    await runSimulation({
      nextCustomGym: nextCustom,
      preferGymId: "custom-user-gym",
    });
  };

  const handleClearCustomGym = async () => {
    setCustomGym(null);
    setGymSearchInput("");
    setGymSearchNote(null);
    setPlaceCandidates([]);
    setPlaceSearchHint(null);
    const firstAi = results.find((r) => r.gym.rank > 0);
    await runSimulation({
      nextCustomGym: null,
      preferGymId: firstAi?.gym.id,
    });
  };

  const handleStartWalk = () => {
    if (!selectedResult) return;
    setWalkCompleted(false);
    setWalkProgress(0);
    setStage(3);
    setTimeout(scrollToFlowTop, 40);
  };

  // ==================== STEP 3 -> 4 해금 ====================
  const handleUnlockReceipt = () => {
    if (!walkCompleted) return;
    setStage(4);
    setTimeout(scrollToFlowTop, 40);
  };

  const selectedResult =
    results.find((r) => r.gym.id === selectedGymId) ?? results[0];
  const aiTop = results.find((r) => r.gym.rank === 1) ?? results[0];
  const customResult = results.find((r) => r.gym.rank === 0) ?? null;
  const bestSurvivor = useMemo(() => {
    if (!results.length) return null;
    return [...results].sort((a, b) => b.survivalRatePct - a.survivalRatePct)[0];
  }, [results]);

  const savingsVsAiTop =
    aiTop && bestSurvivor
      ? Math.max(0, aiTop.donatedCost - bestSurvivor.donatedCost)
      : 0;

  const compareAlternative = useMemo(() => {
    if (!selectedResult || results.length < 2) return null;
    if (
      compareAltId &&
      compareAltId !== selectedResult.gym.id &&
      results.some((r) => r.gym.id === compareAltId)
    ) {
      return results.find((r) => r.gym.id === compareAltId) ?? null;
    }
    if (bestSurvivor && bestSurvivor.gym.id !== selectedResult.gym.id) {
      return bestSurvivor;
    }
    return results.find((r) => r.gym.id !== selectedResult.gym.id) ?? null;
  }, [compareAltId, results, selectedResult, bestSurvivor]);

  const isGymSaved = useCallback(
    (gymId: string) => {
      const targetId = makeWatchlistId(gymId, originLabel);
      return watchlist.some((item) => item.id === targetId);
    },
    [watchlist, originLabel]
  );

  const handleToggleWatchlist = useCallback(
    (targetResult: GhostSimulationResult) => {
      const item = buildWatchlistItem({
        result: targetResult,
        origin,
        originLabel,
        monthlyFee,
        months,
        week: dataset.week,
      });
      setWatchlist((prev) => toggleWatchlistItem(prev, item).next);
    },
    [origin, originLabel, monthlyFee, months, dataset.week]
  );

  const handleRemoveWatchlist = useCallback((id: string) => {
    setWatchlist((prev) => removeWatchlistItem(prev, id));
  }, []);

  const handleLoadWatchlistItem = useCallback(
    async (item: SavedWatchlistItem) => {
      setWatchlistOpen(false);
      setRegionKey(item.regionKey);
      setCategoryKey(item.categoryKey);
      setOrigin(item.origin);
      setOriginLabel(item.originLabel);
      setMonthlyFee(item.monthlyFee);
      setMonths(item.months);
      setHomeConfirmed(true);
      setWalkCompleted(true);
      setStage(4);
      const isCustom = item.gymRank === 0;
      const nextCustom: CustomGymState | null = isCustom
        ? { name: item.gymName, coord: item.gymCoord }
        : null;
      setCustomGym(nextCustom);
      await runSimulation({
        nextRegionKey: item.regionKey,
        nextCategory: item.categoryKey,
        nextOrigin: item.origin,
        nextOriginLabel: item.originLabel,
        nextMonthlyFee: item.monthlyFee,
        nextMonths: item.months,
        nextCustomGym: nextCustom,
        preferGymId: item.gymId,
      });
      setTimeout(scrollToFlowTop, 60);
    },
    [runSimulation]
  );

  const handleOpenCompareFromBenchmark = useCallback(
    async (row: HomeBenchmarkRow) => {
      setActiveCampusSlug(row.campus.slug);
      setRegionKey(row.campus.regionKey);
      setOrigin(row.campus.campusCenter);
      setOriginLabel(row.campus.shortName);
      setStationCoord(row.campus.stationCoord);
      setStationLabel(row.campus.subwayStation);
      setHomeConfirmed(true);
      setWalkCompleted(true);
      setCompareAltId(row.bestSurvivor.gym.id);
      setStage(4);
      await runSimulation({
        nextRegionKey: row.campus.regionKey,
        nextCategory: row.categoryKey,
        nextOrigin: row.campus.campusCenter,
        nextOriginLabel: row.campus.shortName,
        nextStationCoord: row.campus.stationCoord,
        nextStationLabel: row.campus.subwayStation,
        nextCustomGym: null,
        preferGymId: row.aiTop.gym.id,
      });
      setTimeout(scrollToFlowTop, 60);
    },
    [runSimulation]
  );

  // 친구 초대 링크(?mate=1&...)로 진입 시 출발지 복원 후 헬스 메이트 섹션으로 이동
  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("mate") !== "1") return;
    const lat = Number(sp.get("lat"));
    const lng = Number(sp.get("lng"));
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      const ol = (sp.get("ol") || "친구 출발지").slice(0, 30);
      const rk = sp.get("rk") || regionKey;
      setOrigin({ lat, lng });
      setOriginLabel(ol);
      setRegionKey(rk);
      const blat = Number(sp.get("blat"));
      const blng = Number(sp.get("blng"));
      const bl = sp.get("bl")?.slice(0, 30);
      if (Number.isFinite(blat) && Number.isFinite(blng) && bl) {
        setMateInviteState({
          friendLabel: bl,
          friendCoord: { lat: blat, lng: blng },
          autoRun: true,
        });
      }
      setTimeout(() => {
        mateSectionRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      }, 150);
    }
  }, [regionKey]);

  const receiptStage = selectedResult
    ? getGhostStageByHp(selectedResult.willpowerEnd)
    : GHOST_STAGES[3];

  const donationInsight = useMemo(() => {
    if (!selectedResult) return null;
    return getDonationInsight(
      selectedResult.donatedCost,
      selectedResult.totalMembershipCost
    );
  }, [selectedResult]);

  // 공유받은 URL(?share=1&...)로 진입 시 즉시 해당 영수증(STEP 4) 복원
  useEffect(() => {
    if (sharedInitRef.current || typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("share") !== "1") return;
    const lat = Number(sp.get("lat"));
    const lng = Number(sp.get("lng"));
    const glat = Number(sp.get("glat"));
    const glng = Number(sp.get("glng"));
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      !Number.isFinite(glat) ||
      !Number.isFinite(glng)
    ) {
      return;
    }
    sharedInitRef.current = true;
    const sharedHome = (sp.get("home") || "공유된 출발지").slice(0, 30);
    const sharedGymName = (sp.get("gym") || "공유된 헬스장").slice(0, 40);
    const sharedFee = Math.min(
      1200000,
      Math.max(10000, Number(sp.get("fee")) || monthlyFee)
    );
    const sharedMonths = [1, 3, 6, 12].includes(Number(sp.get("months")))
      ? Number(sp.get("months"))
      : months;
    const sharedRegion = sp.get("region") || regionKey;
    const sharedCustom: CustomGymState = {
      name: sharedGymName,
      coord: { lat: glat, lng: glng },
    };

    setRegionKey(sharedRegion);
    setOrigin({ lat, lng });
    setOriginLabel(sharedHome);
    setMonthlyFee(sharedFee);
    setMonths(sharedMonths);
    setCustomGym(sharedCustom);
    setHomeConfirmed(true);
    setWalkCompleted(true);
    setIsSharedView(true);
    setStage(4);

    void runSimulation({
      nextRegionKey: sharedRegion,
      nextOrigin: { lat, lng },
      nextOriginLabel: sharedHome,
      nextMonthlyFee: sharedFee,
      nextMonths: sharedMonths,
      nextCustomGym: sharedCustom,
      preferGymId: "custom-user-gym",
    });
  }, [months, monthlyFee, regionKey, runSimulation]);

  const handleDownloadReceiptPng = async () => {
    if (!selectedResult || savingReceipt) return;
    setSavingReceipt(true);
    try {
      await downloadReceiptPng({
        result: selectedResult,
        originLabel,
        months,
        isCustomFee,
        genrankWeek: dataset.week,
        stageTitle: receiptStage.shortTitle,
        stageLevel: receiptStage.level,
        stageAccent: receiptStage.accent,
        stageImageSrc: receiptStage.imageSrc,
      });
      setSavedReceipt(true);
      setTimeout(() => setSavedReceipt(false), 2400);
    } catch {
      setErrorMsg("영수증 이미지 생성 중 오류가 발생했습니다.");
    } finally {
      setSavingReceipt(false);
    }
  };

  const handleCopyShareLink = async () => {
    if (!selectedResult || typeof window === "undefined") return;
    const params = new URLSearchParams({
      share: "1",
      home: originLabel,
      lat: origin.lat.toFixed(5),
      lng: origin.lng.toFixed(5),
      gym: selectedResult.gym.name,
      glat: selectedResult.gym.coord.lat.toFixed(5),
      glng: selectedResult.gym.coord.lng.toFixed(5),
      fee: String(monthlyFee),
      months: String(months),
      region: regionKey,
    });
    const shareUrl = `${window.location.origin}/?${params.toString()}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2200);
    } catch {}
  };

  const handleCopyVerdict = async () => {
    if (!selectedResult) return;
    const rankLabel =
      selectedResult.gym.rank === 0
        ? "내 헬스장"
        : `AI ${selectedResult.gym.rank}위`;
    const eqLine = donationInsight ? `\n- 체감 환산: ${donationInsight.headline}` : "";
    const text = `[3주 뒤 유령회원 검산 영수증]\n${originLabel} 출발 -> ${rankLabel} "${selectedResult.gym.name}"\n- 등급: ${receiptStage.shortTitle} (생존율 ${selectedResult.survivalRatePct}%)\n- 도보 ${selectedResult.route.distanceM}m (${selectedResult.route.durationMin}분) · 오르막 +${selectedResult.route.elevationGainM}m (최대 ${selectedResult.route.maxGradePct}%)\n- ${months}개월 결제 시 예상 기부금: ${selectedResult.donatedCost.toLocaleString()}원${eqLine}\n출처: GenRank.com (${dataset.week})`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  const facilityTotal = Math.max(
    1,
    dataset.audit.facilityKeywordHits + dataset.audit.terrainKeywordHits
  );
  const facilityBarPct = Math.round(
    (dataset.audit.facilityKeywordHits / facilityTotal) * 100
  );
  const terrainBarPct = Math.max(
    dataset.audit.terrainKeywordHits > 0 ? 8 : 0,
    Math.round((dataset.audit.terrainKeywordHits / facilityTotal) * 100)
  );

  const routeSourceBadge =
    selectedResult?.route.routeSource === "tmap"
      ? "TMAP 보행자 + DEM 고도"
      : selectedResult?.route.routeSource === "naver"
        ? "네이버 길찾기 + DEM 고도"
        : selectedResult?.route.routeSource === "osrm"
          ? "OSRM 도보 + DEM 고도"
          : "실측 거리 추정 + DEM 고도";

  return (
    <div className="min-h-screen flex flex-col bg-[#0b0d11] text-[#f5f7fa]">
      {/* 미니멀 56px 헤더 — 스포일러 방지용 비클릭 잠금형 4단계 인디케이터 */}
      <header className="sticky top-0 z-50 border-b border-white/[0.06] bg-[#0b0d11]/82 backdrop-blur-xl">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => {
              setStage(1);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            className="flex items-center gap-2.5 cursor-pointer group"
          >
            <img
              src="/images/ghost-lv5.png"
              alt=""
              className="w-6 h-6 object-contain"
            />
            <span className="text-[15px] font-bold tracking-[-0.02em]">
              3주 뒤 유령회원
            </span>
          </button>

          {/* 체험 진입 시에만 보이는 비클릭 잠금형 진행 인디케이터 */}
          {stage > 1 && (
            <div
              aria-label="진행 단계"
              className="hidden sm:flex items-center gap-2 text-[11px] font-medium"
            >
              <span className="text-[#2ee59d]">1 내 집</span>
              <span className="text-white/20">→</span>
              <span
                className={
                  stage === 2 ? "text-[#f5f7fa] font-bold" : "text-[#2ee59d]"
                }
              >
                2 내 헬스장
              </span>
              <span className="text-white/20">→</span>
              <span
                className={
                  stage === 3
                    ? "text-[#f5f7fa] font-bold"
                    : stage > 3
                      ? "text-[#2ee59d]"
                      : "text-[#646e80] inline-flex items-center gap-1"
                }
              >
                {stage < 3 && <Lock className="w-3 h-3" />}3 언덕 체험
              </span>
              <span className="text-white/20">→</span>
              <span
                className={
                  stage === 4
                    ? "text-[#f5f7fa] font-bold"
                    : "text-[#646e80] inline-flex items-center gap-1"
                }
              >
                {stage < 4 && <Lock className="w-3 h-3" />}4 영수증
              </span>
            </div>
          )}

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setWatchlistOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-white/[0.05] border border-white/[0.1] text-[11px] font-semibold text-[#e6ebf2] hover:bg-white/[0.1] transition-colors cursor-pointer"
            >
              <Bookmark className="w-3 h-3 text-[#2ee59d]" />
              <span>보관함</span>
              <span className="px-1.5 py-0.2 rounded-full bg-[#2ee59d]/15 text-[#2ee59d] tabular-nums">
                {watchlist.length}
              </span>
            </button>
            <a
              href={buildGenRankRegionUrl(categoryKey, regionKey)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#646e80] hover:text-[#f5f7fa] transition-colors"
            >
              <span className="hidden xs:inline">출처: </span>GenRank.com
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      </header>

      {watchlistOpen && (
        <SavedWatchlistPanel
          variant="drawer"
          items={watchlist}
          status={genrankStatus}
          onRemove={handleRemoveWatchlist}
          onLoadItem={handleLoadWatchlistItem}
          onClose={() => setWatchlistOpen(false)}
        />
      )}

      <main className="flex-1">
        {/* ==================== LANDING HOOK (Stage 1일 때만 노출) ==================== */}
        {stage === 1 && (
          <>
            {/* BEAT 1: 풀블리드 16:9 야간 서울 언덕길 3D 유령 시네마틱 히어로 */}
            {/* 모바일(<md): 상단 16:9 유령 영상(가림 없음) + 하단 캡션/카피 분리 / 데스크톱(md+): 풀블리드 오버레이 유지 */}
            <section className="relative w-full overflow-hidden border-b border-white/[0.06] bg-[#0b0d11] md:min-h-[600px] lg:min-h-[650px] md:flex md:items-center">
              {/* VIDEO STAGE: 모바일은 상단 16:9 독립 영역, 데스크톱은 섹션 전체 풀블리드 배경 */}
              <div className="relative w-full aspect-[16/9] md:aspect-auto md:absolute md:inset-0 md:h-full overflow-hidden bg-[#0b0d11]">
                <video
                  src="/videos/hero-night-hill.mp4"
                  poster="/images/hero-night-hill-poster.png"
                  autoPlay
                  loop
                  muted
                  playsInline
                  aria-label="야간 서울 언덕길을 걷다 24H 헬스장 앞에서 지쳐 되돌아가는 Lv.5 명예 기부천사 3D 유령 애니메이션"
                  className="w-full h-full object-cover object-center md:scale-[1.01]"
                />
                {/* 모바일 영상 하단 경계만 본문 배경(#0b0d11)과 자연스럽게 연결 */}
                <div
                  aria-hidden="true"
                  className="md:hidden pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-[#0b0d11] to-transparent"
                />
              </div>

              {/* 데스크톱: 좌측 3D 씬은 선명하게 살리고 우측 카피 영역만 자연스럽게 어둡히는 그라데이션 */}
              <div
                aria-hidden="true"
                className="hidden md:block pointer-events-none absolute inset-0"
                style={{
                  background:
                    "linear-gradient(90deg, rgba(11,13,17,0.06) 0%, rgba(11,13,17,0.10) 40%, rgba(11,13,17,0.72) 60%, rgba(11,13,17,0.93) 100%)",
                }}
              />
              {/* 데스크톱 상·하단 경계 페이드 */}
              <div
                aria-hidden="true"
                className="hidden md:block pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-[#0b0d11]/75 to-transparent"
              />
              <div
                aria-hidden="true"
                className="hidden md:block pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#0b0d11] via-[#0b0d11]/60 to-transparent"
              />

              {/* FOREGROUND HERO COPY: 모바일은 영상 아래에 독립 배치, 데스크톱은 우측 6컬럼 오버레이 */}
              <div className="relative z-10 w-full max-w-6xl mx-auto px-5 sm:px-8 pt-6 pb-12 md:py-20">
                <div className="grid grid-cols-1 md:grid-cols-12 items-center gap-6">
                  {/* 데스크톱에서만 좌측 6컬럼(3D 유령 씬) 개방 */}
                  <div className="hidden md:block md:col-span-6" aria-hidden="true" />

                  {/* RIGHT: 공감 훅 뱃지 + 헤드라인 + 직관적 서비스 설명 + 3단계 흐름 + CTA 버튼 */}
                  <div className="md:col-span-6 md:pl-8 flex flex-col items-center md:items-start text-center md:text-left">
                    <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#0b0d11]/75 backdrop-blur-md border border-white/[0.14] text-[11px] font-medium text-[#d5dce6] mb-5">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#ff5a36]" />
                      <span>
                        6개월 결제 직전 · 자취방·집 근처 헬스장 고르는 대학생·직장인용
                      </span>
                    </div>

                    <h1 className="text-[28px] sm:text-[38px] lg:text-[42px] font-bold tracking-[-0.035em] leading-[1.18] drop-shadow-[0_4px_24px_rgba(0,0,0,0.65)]">
                      헬스장, 3주 만에 안 가는 이유
                      <br />
                      <span className="text-[#ff5a36]">
                        결국 집에서 가는 길입니다.
                      </span>
                    </h1>

                    <p className="mt-4 text-sm sm:text-[15px] text-[#cfd7e3] max-w-lg leading-relaxed drop-shadow-[0_2px_12px_rgba(0,0,0,0.75)]">
                      내 집에서 헬스장까지 실제 도보 거리와 오르막 경사를 계산해,
                      <br className="hidden sm:inline" />
                      결제 버튼 누르기 10초 전에{" "}
                      <strong className="text-[#f5f7fa] font-semibold">
                        유령회원 확률과 날릴 회비(기부금)
                      </strong>
                      를 미리 알려드립니다.
                    </p>

                    <div className="mt-5 flex flex-wrap items-center justify-center md:justify-start gap-x-2 gap-y-1 text-[11px] sm:text-xs text-[#9aa5b6]">
                      <span className="text-[#e6ebf2] font-medium">① 내 집 입력</span>
                      <span className="text-white/25">→</span>
                      <span className="text-[#e6ebf2] font-medium">② 헬스장 선택</span>
                      <span className="text-white/25">→</span>
                      <span className="text-[#2ee59d] font-semibold">③ 언덕 · 기부금 · A vs B 대안 비교</span>
                    </div>

                    <div className="mt-7 flex flex-wrap items-center justify-center md:justify-start gap-2.5">
                      <button
                        type="button"
                        onClick={scrollToStart}
                        className="px-6 py-3.5 rounded-full bg-[#f5f7fa] text-[#0b0d11] font-bold text-sm inline-flex items-center gap-2 hover:bg-white transition-all shadow-[0_14px_40px_rgba(0,0,0,0.45)] cursor-pointer"
                      >
                        내 헬스장 유령 확률 계산하기
                        <ArrowDown className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          mateSectionRef.current?.scrollIntoView({
                            behavior: "smooth",
                            block: "start",
                          })
                        }
                        className="px-5 py-3.5 rounded-full bg-[#0b0d11]/75 backdrop-blur-md border border-white/[0.16] text-[#e6ebf2] font-semibold text-xs sm:text-sm inline-flex items-center gap-1.5 hover:bg-white/[0.1] transition-all cursor-pointer"
                      >
                        <Users className="w-4 h-4 text-[#2ee59d]" />
                        친구와 2인 매칭
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* BEAT 2: 스크롤 1번 — 왜 안 가게 될까? 3단계 스토리 훅 + 5단계 유령 진화 프리뷰 */}
            <section className="border-b border-white/[0.05] bg-[#0e1117]/60">
              <div className="max-w-5xl mx-auto px-4 sm:px-6 py-16 sm:py-20 space-y-14">
                {/* 3단계 공감 → AI 팩트 반전 → 해결 스토리 */}
                <div className="space-y-6">
                  <div className="max-w-2xl space-y-2">
                    <div className="text-xs font-semibold text-[#ff5a36]">
                      우리가 매번 헬스장에 회비를 기부하는 이유
                    </div>
                    <h2 className="text-2xl sm:text-3xl font-bold tracking-[-0.025em] leading-snug">
                      별점·기구·AI 1위만 보고 등록했다가,
                      <br />
                      집 앞 언덕길에서 무너집니다.
                    </h2>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {/* 카드 1: 현실 공감 */}
                    <div className="bg-[#13161d] border border-white/[0.07] rounded-3xl p-6 flex flex-col justify-between space-y-4">
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-3">
                          <div className="text-[11px] font-bold tracking-wider text-[#9aa3b2]">
                            01 · 진짜 포기 원인
                          </div>
                          <img
                            src="/images/hook-hill.jpg"
                            alt="오르막길에서 멈춘 유령 아이콘"
                            className="w-16 h-16 rounded-2xl object-cover ring-1 ring-white/[0.06]"
                          />
                        </div>
                        <h3 className="text-base sm:text-lg font-bold text-[#f5f7fa] leading-snug">
                          퇴근길 5분 차이,
                          <br />
                          숨 차는 오르막 한 번
                        </h3>
                        <p className="text-xs sm:text-[13px] text-[#9aa3b2] leading-relaxed">
                          기구가 아무리 좋아도 비 오는 날, 지친 퇴근길에 급경사 언덕이
                          버티고 있으면 발걸음이 집으로 꺾입니다.
                        </p>
                      </div>
                      <div className="pt-3 border-t border-white/[0.06] text-xs font-semibold text-[#c5cdd9]">
                        결국 3주 만에 출석 0회 → 회비 기부
                      </div>
                    </div>

                    {/* 카드 2: AI 추천의 맹점 (GenRank 실측 데이터) */}
                    <div className="bg-[#13161d] border border-[#ff5a36]/25 rounded-3xl p-6 flex flex-col justify-between space-y-4">
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-3">
                          <div className="text-[11px] font-bold tracking-wider text-[#ff8b73]">
                            02 · AI 추천의 맹점
                          </div>
                          <img
                            src="/images/hook-ai-blind.jpg"
                            alt="언덕을 보지 못하는 AI 별점 아이콘"
                            className="w-16 h-16 rounded-2xl object-cover ring-1 ring-white/[0.06]"
                          />
                        </div>
                        <h3 className="text-base sm:text-lg font-bold text-[#f5f7fa] leading-snug">
                          AI도 우리 집 언덕은
                          <br />단 한 번도 말하지 않습니다
                        </h3>
                        <p className="text-xs sm:text-[13px] text-[#9aa3b2] leading-relaxed">
                          GenRank에 수집된 AI {dataset.audit.modelCount}개 모델의 실제
                          추천 답변을 분석해 봤습니다.
                        </p>
                      </div>
                      <div className="pt-3 border-t border-white/[0.06] grid grid-cols-2 gap-2">
                        <div>
                          <div className="text-[11px] text-[#9aa3b2]">시설·24시 언급</div>
                          <div className="text-2xl font-bold tabular-nums text-[#f5f7fa]">
                            {dataset.audit.facilityKeywordHits}
                            <span className="text-xs font-medium text-[#646e80] ml-0.5">회</span>
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-[#ff9b85]">언덕·경사 언급</div>
                          <div className="text-2xl font-bold tabular-nums text-[#ff5a36]">
                            {dataset.audit.terrainKeywordHits}
                            <span className="text-xs font-medium text-[#ff8b73] ml-0.5">회</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* 카드 3: 이 서비스가 하는 일 */}
                    <div className="bg-[#13161d] border border-[#2ee59d]/20 rounded-3xl p-6 flex flex-col justify-between space-y-4">
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-3">
                          <div className="text-[11px] font-bold tracking-wider text-[#2ee59d]">
                            03 · 결제 전 30초 검산
                          </div>
                          <img
                            src="/images/hook-receipt.jpg"
                            alt="고도 그래프와 기부금 영수증 아이콘"
                            className="w-16 h-16 rounded-2xl object-cover ring-1 ring-white/[0.06]"
                          />
                        </div>
                        <h3 className="text-base sm:text-lg font-bold text-[#f5f7fa] leading-snug">
                          내 동선 기준 생존율과
                          <br />
                          예상 기부금을 미리 계산
                        </h3>
                        <p className="text-xs sm:text-[13px] text-[#9aa3b2] leading-relaxed">
                          내 집과 헬스장 사이의 실제 보행 경로·지형 고도(DEM)를 재서
                          등록해도 끝까지 다닐 수 있을지 영수증으로 뽑아드립니다.
                        </p>
                      </div>
                      <div className="pt-3 border-t border-white/[0.06] text-xs font-semibold text-[#2ee59d]">
                        전국 69개 권역 AI 추천 + 내 헬스장 직접 검색
                      </div>
                    </div>
                  </div>
                </div>

                {/* 5단계 유령 진화 라인업 (호기심 유발) */}
                <div className="space-y-4">
                  <div className="flex items-end justify-between gap-2">
                    <div>
                      <div className="text-xs font-medium text-[#9aa3b2]">
                        출석 영혼 상태 5단계
                      </div>
                      <h3 className="mt-1 text-lg sm:text-xl font-bold tracking-tight">
                        내 동선에서는 몇 단계 유령이 될까?
                      </h3>
                    </div>
                    <span className="hidden sm:inline text-xs text-[#646e80]">
                      실제 도보 거리 · DEM 언덕 경사 기반
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    {GHOST_STAGES.map((s) => (
                      <div
                        key={s.level}
                        className="bg-[#13161d] border border-white/[0.06] rounded-3xl p-4 flex flex-col items-center text-center"
                      >
                        <div className="relative w-20 h-20 sm:w-24 sm:h-24 flex items-center justify-center">
                          <div
                            className="absolute inset-2 rounded-full blur-xl opacity-70"
                            style={{ backgroundColor: s.glow }}
                          />
                          <img
                            src={s.imageSrc}
                            alt={s.shortTitle}
                            className="relative w-full h-full object-contain"
                          />
                        </div>
                        <div
                          className="mt-2 text-[11px] font-bold"
                          style={{ color: s.accent }}
                        >
                          Lv.{s.level}
                        </div>
                        <div className="text-xs font-semibold text-[#f5f7fa] mt-0.5">
                          {s.title}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          </>
        )}

        {/* ==================== 4-STEP GATED INTERACTIVE WORKFLOW ==================== */}
        <div
          ref={flowTopRef}
          className="max-w-5xl w-full mx-auto px-4 sm:px-6 py-12 sm:py-16"
        >
          {slowLoading && loading && (
            <div className="mb-6">
              <ApiStateNotice
                kind="slow"
                title="보행 경로와 30m 지형 고도를 불러오는 데 시간이 조금 더 걸리고 있습니다..."
                detail="TMAP 보행자 경로 및 Open-Meteo 고도 서버 응답을 기다리는 중입니다. 잠시만 기다려 주세요."
              />
            </div>
          )}

          {errorMsg && (
            <div className="mb-6">
              <ApiStateNotice
                kind="error"
                title={errorMsg}
                detail="주소 오타를 확인하거나 아래 버튼으로 다시 요청할 수 있습니다."
                onRetry={
                  lastRetryRef.current
                    ? () => lastRetryRef.current?.()
                    : undefined
                }
              />
            </div>
          )}

          {!loading && results.length === 0 && (
            <div className="mb-6">
              <ApiStateNotice
                kind="empty"
                title="이 권역에서 분석할 헬스장 후보를 불러오지 못했습니다."
                detail="다른 생활권을 선택하거나 검색창에 동네·지하철역을 입력해 다시 검산해 주세요."
                onRetry={() => void runSimulation({})}
              />
            </div>
          )}

          {/* ==================== STEP 1: 내 집(출발지)만 깔끔하게 설정 ==================== */}
          {stage === 1 && (
            <section ref={startSectionRef} id="start-check" className="space-y-6">
              <div className="max-w-2xl space-y-2">
                <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2ee59d]">
                  <Home className="w-3.5 h-3.5" />
                  <span>STEP 1 · 내 집 설정</span>
                </div>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-[-0.025em]">
                  어디서 출발하세요?
                </h2>
                <p className="text-xs sm:text-sm text-[#9aa3b2]">
                  집 주소, 지하철역, 대학 이름을 입력하거나 지도를 탭해 내 집
                  위치를 먼저 찍어 주세요.
                </p>
              </div>

              {/* 심플 검색바 + 대표 5개 칩 */}
              <div className="space-y-3">
                <form
                  onSubmit={handleSearchHome}
                  className="flex items-center gap-2 bg-[#13161d] border border-white/[0.12] focus-within:border-white/35 rounded-full p-1.5 pl-4 shadow-xl transition-colors"
                >
                  <Search className="w-4 h-4 text-[#646e80] shrink-0" />
                  <input
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="예: 고려대 안암, 보문역, 성수동, 판교역, 부산 서면"
                    className="flex-1 bg-transparent text-xs sm:text-sm text-[#f5f7fa] placeholder:text-[#646e80] focus:outline-none py-2.5"
                  />
                  <button
                    type="button"
                    onClick={handleUseGps}
                    title="내 현재 위치"
                    className="p-2 rounded-full text-[#9aa3b2] hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
                  >
                    <Compass className="w-4 h-4" />
                  </button>
                  <button
                    type="submit"
                    disabled={resolvingLocation || !searchInput.trim()}
                    className="px-4 py-2.5 rounded-full bg-[#f5f7fa] text-[#0b0d11] text-xs font-bold hover:bg-white disabled:opacity-40 transition-colors inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    {resolvingLocation ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    내 집 찾기
                  </button>
                </form>

                {/* 대표 5개 빠른 선택 */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] text-[#646e80] mr-1">
                    빠른 선택
                  </span>
                  {featuredCampuses.map((c) => {
                    const active = activeCampusSlug === c.slug;
                    return (
                      <button
                        key={c.slug}
                        type="button"
                        onClick={() => handleSelectCampus(c)}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-all cursor-pointer border ${
                          active
                            ? "bg-[#f5f7fa] text-[#0b0d11] border-[#f5f7fa] font-semibold"
                            : "bg-white/[0.03] text-[#9aa3b2] border-white/[0.07] hover:text-white hover:bg-white/[0.07]"
                        }`}
                      >
                        {c.shortName}
                      </button>
                    );
                  })}
                </div>

                {(locationNotice || resolvedMode) && (
                  <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 rounded-2xl bg-white/[0.03] border border-white/[0.07] text-xs text-[#9aa3b2]">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[#2ee59d]">
                      <MapPin className="w-3.5 h-3.5" />
                      {originLabel}
                    </span>
                    {resolvedMode && (
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/[0.06] text-[#cfd6e3]">
                        {resolvedMode}
                      </span>
                    )}
                    {locationNotice && (
                      <span className="text-[#9aa3b2] leading-snug">
                        {locationNotice}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* 내 집 핀만 깔끔하게 보여주는 지도 (헬스장 핀 숨김) */}
              <GymRouteMap
                origin={origin}
                originLabel={originLabel}
                stationCoord={stationCoord}
                stationLabel={stationLabel}
                results={results}
                selectedGymId={selectedResult?.gym.id ?? ""}
                onMoveOrigin={handleMoveOrigin}
                showGyms={false}
                hideSurvivalSpoiler
                hintText="지도를 탭하거나 흰색 핀을 끌어 내 집 위치를 맞추세요"
                heightClass="h-[340px] sm:h-[420px]"
              />

              {/* Step 1 확정 CTA -> Step 2 해금 */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
                <div className="text-xs text-[#9aa3b2]">
                  현재 내 집:{" "}
                  <strong className="text-[#f5f7fa]">{originLabel}</strong>
                  <span className="text-[#646e80] ml-2 tabular-nums">
                    ({origin.lat.toFixed(4)}, {origin.lng.toFixed(4)})
                  </span>
                </div>

                <button
                  type="button"
                  disabled={loading || !results.length}
                  onClick={handleConfirmHome}
                  className="px-7 py-4 rounded-2xl bg-[#f5f7fa] text-[#0b0d11] font-bold text-sm inline-flex items-center justify-center gap-2 hover:bg-white transition-all disabled:opacity-45 cursor-pointer shadow-lg"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      주변 AI 추천 지점 불러오는 중...
                    </>
                  ) : (
                    <>
                      {homeConfirmed ? `"${originLabel}"` : "이 위치"}로 내 집
                      확정 → 헬스장 고르기
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>
            </section>
          )}

          {/* ==================== STEP 2: 내 헬스장 설정 (AI 추천 vs 직접 검색/지도 찍기) ==================== */}
          {stage === 2 && (
            <section className="space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="space-y-1.5">
                  <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2ee59d]">
                    <Dumbbell className="w-3.5 h-3.5" />
                    <span>STEP 2 · 내 헬스장 선택 ({originLabel} 기준)</span>
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-bold tracking-[-0.025em]">
                    어떤 헬스장을 검산해 볼까요?
                  </h2>
                  <p className="text-xs sm:text-sm text-[#9aa3b2]">
                    AI 추천 헬스장을 고르거나, 내가 고민 중인 헬스장을 직접
                    검색·지도에 찍어 비교할 수 있습니다.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setStage(1)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/[0.04] border border-white/[0.08] text-xs font-medium text-[#cfd6e3] hover:text-white cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  내 집 다시 고르기
                </button>
              </div>

              {/* 직접 내 헬스장 검색 바 + 주변 헬스장 탐색 + 다중 후보 선택 */}
              <div className="space-y-2.5">
                <form
                  onSubmit={handleSearchCustomGym}
                  className="flex flex-wrap sm:flex-nowrap items-center gap-2 bg-[#13161d] border border-white/[0.12] focus-within:border-[#2ee59d]/50 rounded-3xl sm:rounded-full p-1.5 pl-4 shadow-xl transition-colors"
                >
                  <Dumbbell className="w-4 h-4 text-[#2ee59d] shrink-0" />
                  <input
                    type="text"
                    value={gymSearchInput}
                    onChange={(e) => setGymSearchInput(e.target.value)}
                    placeholder="내가 다니는·고민 중인 헬스장 이름 검색 (TMAP·네이버·카카오)"
                    className="flex-1 min-w-[180px] bg-transparent text-xs sm:text-sm text-[#f5f7fa] placeholder:text-[#646e80] focus:outline-none py-2.5"
                  />
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleFindNearbyGyms}
                      disabled={loadingNearbyGyms}
                      className="px-3.5 py-2.5 rounded-full bg-white/[0.06] text-[#cfd6e3] text-xs font-semibold hover:bg-white/[0.12] hover:text-white disabled:opacity-40 transition-all inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {loadingNearbyGyms ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <LocateFixed className="w-3.5 h-3.5 text-[#2ee59d]" />
                      )}
                      주변 탐색
                    </button>
                    <button
                      type="submit"
                      disabled={resolvingGym || !gymSearchInput.trim()}
                      className="px-4 py-2.5 rounded-full bg-[#2ee59d] text-[#0b0d11] text-xs font-bold hover:brightness-110 disabled:opacity-35 transition-all inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {resolvingGym ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Search className="w-3.5 h-3.5" />
                      )}
                      검색
                    </button>
                  </div>
                </form>

                {/* 다중 후보 선택 리스트 (네이버·카카오·OSM 결과) */}
                {placeCandidates.length > 0 && (
                  <div className="bg-[#13161d] border border-white/[0.1] rounded-3xl p-3 space-y-2 shadow-2xl">
                    <div className="flex items-center justify-between px-2 pt-0.5">
                      <span className="text-[11px] font-semibold text-[#cfd6e3]">
                        검색된 헬스장 후보 ({placeCandidates.length}곳) — 하나를 선택하세요
                      </span>
                      <button
                        type="button"
                        onClick={() => setPlaceCandidates([])}
                        className="text-[11px] text-[#646e80] hover:text-white cursor-pointer"
                      >
                        닫기
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-56 overflow-y-auto">
                      {placeCandidates.map((c, idx) => (
                        <button
                          key={`${c.name}-${idx}`}
                          type="button"
                          onClick={() => handleSelectPlaceCandidate(c)}
                          className="text-left px-3.5 py-2.5 rounded-2xl bg-[#0b0d11] border border-white/[0.07] hover:border-[#2ee59d]/50 hover:bg-white/[0.04] transition-all cursor-pointer flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
                                  c.source === "tmap"
                                    ? "bg-[#3b82f6]/20 text-[#60a5fa]"
                                    : c.source === "naver"
                                      ? "bg-[#03c75a]/18 text-[#03c75a]"
                                      : c.source === "kakao"
                                        ? "bg-[#fee500]/18 text-[#fee500]"
                                        : "bg-white/[0.08] text-[#9aa3b2]"
                                }`}
                              >
                                {c.source === "tmap"
                                  ? "TMAP"
                                  : c.source === "naver"
                                    ? "네이버"
                                    : c.source === "kakao"
                                      ? "카카오"
                                      : "OSM"}
                              </span>
                              <span className="text-xs font-bold text-[#f5f7fa] truncate">
                                {c.name}
                              </span>
                            </div>
                            <div className="mt-0.5 text-[11px] text-[#646e80] truncate">
                              {c.address}
                            </div>
                          </div>
                          {typeof c.distanceM === "number" && (
                            <span className="text-[11px] font-semibold tabular-nums text-[#2ee59d] shrink-0">
                              {c.distanceM >= 1000
                                ? `${(c.distanceM / 1000).toFixed(1)}km`
                                : `${c.distanceM}m`}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {placeSearchHint && (
                  <p className="px-2 text-[11px] text-[#646e80]">
                    {placeSearchHint}
                  </p>
                )}

                {gymSearchNote && (
                  <div className="flex items-center justify-between gap-2 px-4 py-2.5 rounded-2xl bg-[#2ee59d]/10 border border-[#2ee59d]/25 text-xs text-[#2ee59d]">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <Check className="w-3.5 h-3.5" />
                      {gymSearchNote}
                    </span>
                    <button
                      type="button"
                      onClick={handleClearCustomGym}
                      className="text-[11px] text-[#9aa3b2] hover:text-white inline-flex items-center gap-1 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                      초기화
                    </button>
                  </div>
                )}
              </div>

              {/* 좌 7칸 지도 (AI 핀 + 지도 탭해서 직접 찍기) / 우 5칸 지점 선택 리스트 (스포일러 없음!) */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                <div className="lg:col-span-7">
                  <GymRouteMap
                    origin={origin}
                    originLabel={originLabel}
                    stationCoord={stationCoord}
                    stationLabel={stationLabel}
                    results={results}
                    selectedGymId={selectedResult?.gym.id ?? ""}
                    onSelectGym={(id) => setSelectedGymId(id)}
                    onPickGymCoord={handlePickGymOnMap}
                    showGyms
                    hideSurvivalSpoiler
                    hintText="AI 추천 핀을 고르거나 지도를 탭해 내 헬스장을 직접 찍으세요"
                    heightClass="h-[340px] sm:h-[430px]"
                  />
                </div>

                <div className="lg:col-span-5 bg-[#13161d] border border-white/[0.08] rounded-[26px] p-4 flex flex-col justify-between gap-3 max-h-[430px]">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-xs font-bold text-[#f5f7fa]">
                      {dataset.regionLabel} 추천 · 내 헬스장
                    </span>
                    <span className="text-[11px] text-[#646e80]">
                      생존율은 걸어본 뒤 공개
                    </span>
                  </div>

                  <div className="flex-1 overflow-y-auto space-y-2 pr-0.5">
                    {results.map((r) => {
                      const active = r.gym.id === selectedResult?.gym.id;
                      const isCustom = r.gym.rank === 0;
                      return (
                        <div
                          key={r.gym.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => setSelectedGymId(r.gym.id)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              setSelectedGymId(r.gym.id);
                            }
                          }}
                          className={`w-full text-left px-3.5 py-3 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${
                            active
                              ? "bg-[#f5f7fa] text-[#0b0d11] border-[#f5f7fa] shadow-md"
                              : "bg-[#0b0d11]/70 text-[#f5f7fa] border-white/[0.07] hover:border-white/20"
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                  isCustom
                                    ? active
                                      ? "bg-[#0b0d11] text-[#2ee59d]"
                                      : "bg-[#2ee59d]/15 text-[#2ee59d]"
                                    : active
                                      ? "bg-[#0b0d11]/12 text-[#0b0d11]"
                                      : "bg-white/[0.08] text-[#9aa3b2]"
                                }`}
                              >
                                {isCustom ? "내 헬스장" : `AI #${r.gym.rank}`}
                              </span>
                              <span className="text-xs font-bold truncate">
                                {r.gym.name}
                              </span>
                            </div>
                            <div
                              className={`mt-1 text-[11px] truncate ${
                                active ? "text-[#0b0d11]/70" : "text-[#646e80]"
                              }`}
                            >
                              {r.gym.address || r.gym.regionLabel}
                            </div>
                          </div>

                          <div className="flex flex-col items-end gap-1 shrink-0">
                            <div
                              className={`text-[11px] font-semibold tabular-nums ${
                                active ? "text-[#0b0d11]" : "text-[#9aa3b2]"
                              }`}
                            >
                              {r.route.distanceM}m
                            </div>
                            {!isCustom && (
                              <a
                                href={buildGenRankEntityUrl(r.gym)}
                                target="_blank"
                                rel="noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className={`inline-flex items-center gap-0.5 text-[10px] ${
                                  active
                                    ? "text-[#0b0d11]/70 hover:text-[#0b0d11]"
                                    : "text-[#646e80] hover:text-[#2ee59d]"
                                }`}
                              >
                                GenRank
                                <ArrowUpRight className="w-2.5 h-2.5" />
                              </a>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* 투명한 회비 입력 카드 (항상 노출 — 통상 평균 시세 vs 실제 회비 직접 입력 명시) */}
              <div className="bg-[#13161d] border border-white/[0.08] rounded-[26px] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#f5f7fa]">
                      <Wallet className="w-3.5 h-3.5 text-[#2ee59d]" />
                      내가 결제할 회비 조건
                    </span>
                    <span
                      className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full border ${
                        isCustomFee
                          ? "bg-[#2ee59d]/12 text-[#2ee59d] border-[#2ee59d]/30"
                          : "bg-white/[0.04] text-[#9aa3b2] border-white/[0.08]"
                      }`}
                    >
                      {isCustomFee
                        ? "직접 입력한 실제 회비 기준"
                        : `전국 평균 시세 기준 (월 ${(FITNESS_CATEGORY_META[categoryKey].defaultFee / 10000).toFixed(1)}만) · 실제 회비로 수정 가능`}
                    </span>
                  </div>

                  {selectedResult && (
                    <a
                      href={`https://map.naver.com/p/search/${encodeURIComponent(
                        `${selectedResult.gym.regionLabel} ${selectedResult.gym.name}`
                      )}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#9aa3b2] hover:text-[#2ee59d] transition-colors"
                    >
                      네이버 플레이스 가격 확인
                      <ArrowUpRight className="w-3 h-3" />
                    </a>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                  {/* 종목 */}
                  <div className="md:col-span-3 space-y-1.5">
                    <div className="text-[11px] text-[#9aa3b2]">종목</div>
                    <div className="grid grid-cols-3 gap-1 bg-[#0b0d11] p-1 rounded-xl border border-white/[0.06]">
                      {CATEGORIES.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => handleSelectCategory(cat)}
                          className={`py-1.5 text-[11px] font-semibold rounded-lg cursor-pointer transition-colors ${
                            categoryKey === cat
                              ? "bg-[#f5f7fa] text-[#0b0d11]"
                              : "text-[#9aa3b2] hover:text-white"
                          }`}
                        >
                          {FITNESS_CATEGORY_META[cat].shortLabel}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 월 회비 (원탭 프리셋 + 직접 숫자 입력) */}
                  <div className="md:col-span-5 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[#9aa3b2]">월 회비 (직접 입력 가능)</span>
                      <span className="text-[#cfd6e3] font-semibold tabular-nums">
                        총 {(monthlyFee * months).toLocaleString()}원
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <div className="flex items-center gap-1 bg-[#0b0d11] border border-white/[0.12] focus-within:border-[#2ee59d]/60 rounded-xl px-2.5 py-1.5 w-28 shrink-0">
                        <input
                          type="number"
                          inputMode="decimal"
                          step="0.5"
                          min="1"
                          max="100"
                          aria-label="월 회비 만원 단위"
                          value={feeInputMan}
                          onChange={(e) => {
                            const raw = e.target.value;
                            setFeeInputMan(raw);
                            const num = parseFloat(raw);
                            if (Number.isFinite(num) && num >= 1 && num <= 100) {
                              const won = Math.round(num * 10000);
                              setMonthlyFee(won);
                              setIsCustomFee(
                                won !== FITNESS_CATEGORY_META[categoryKey].defaultFee
                              );
                              runSimulation({ nextMonthlyFee: won });
                            }
                          }}
                          className="w-full bg-transparent text-xs font-bold tabular-nums text-[#f5f7fa] focus:outline-none"
                        />
                        <span className="text-[11px] text-[#646e80] shrink-0">만/월</span>
                      </div>
                      <div className="flex-1 grid grid-cols-4 gap-1">
                        {FEE_PRESETS_BY_CATEGORY[categoryKey].map((preset) => {
                          const active = monthlyFee === preset;
                          return (
                            <button
                              key={preset}
                              type="button"
                              onClick={() =>
                                applyMonthlyFee(
                                  preset,
                                  preset !== FITNESS_CATEGORY_META[categoryKey].defaultFee
                                )
                              }
                              className={`py-1.5 text-[11px] font-semibold rounded-xl border cursor-pointer tabular-nums transition-colors ${
                                active
                                  ? "bg-white/[0.14] text-white border-white/30"
                                  : "bg-[#0b0d11] text-[#9aa3b2] border-white/[0.06] hover:text-white"
                              }`}
                            >
                              {(preset / 10000).toFixed(1).replace(/\.0$/, "")}만
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* 기간 + 성향 */}
                  <div className="md:col-span-4 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[#9aa3b2]">등록 기간</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const next = !prefersEvening;
                            setPrefersEvening(next);
                            runSimulation({ nextEvening: next });
                          }}
                          className={`text-[10px] cursor-pointer ${
                            prefersEvening ? "text-[#2ee59d]" : "text-[#646e80]"
                          }`}
                        >
                          {prefersEvening ? "✓ 야간" : "야간"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const next = !rainSensitive;
                            setRainSensitive(next);
                            runSimulation({ nextRain: next });
                          }}
                          className={`text-[10px] cursor-pointer ${
                            rainSensitive ? "text-[#2ee59d]" : "text-[#646e80]"
                          }`}
                        >
                          {rainSensitive ? "✓ 우천휴식" : "우천휴식"}
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {[1, 3, 6, 12].map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => {
                            setMonths(m);
                            runSimulation({ nextMonths: m });
                          }}
                          className={`py-1.5 text-[11px] font-semibold rounded-xl border cursor-pointer transition-colors ${
                            months === m
                              ? "bg-[#f5f7fa] text-[#0b0d11] border-[#f5f7fa]"
                              : "bg-[#0b0d11] text-[#9aa3b2] border-white/[0.06] hover:text-white"
                          }`}
                        >
                          {m}개월
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Step 3 진입 CTA */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
                <div className="text-xs text-[#9aa3b2]">
                  선택된 코스:{" "}
                  <strong className="text-[#f5f7fa]">{originLabel}</strong> →{" "}
                  <strong className="text-[#2ee59d]">
                    {selectedResult?.gym.name ?? "헬스장"}
                  </strong>
                  <span className="text-[#646e80] ml-2 tabular-nums">
                    ({months}개월 · 총 {(monthlyFee * months).toLocaleString()}원)
                  </span>
                </div>

                <button
                  type="button"
                  disabled={loading || !selectedResult}
                  onClick={handleStartWalk}
                  className="px-7 py-4 rounded-2xl bg-[#f5f7fa] text-[#0b0d11] font-bold text-sm inline-flex items-center justify-center gap-2 hover:bg-white transition-all disabled:opacity-45 cursor-pointer shadow-lg"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      실제 도보 경로·언덕 계산 중...
                    </>
                  ) : (
                    <>
                      {selectedResult
                        ? `"${selectedResult.gym.name}"까지 유령 걷기 시작`
                        : "유령 걷기 시작"}
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>
            </section>
          )}

          {/* ==================== STEP 3: 지도 위 실시간 5단계 유령 체험 ==================== */}
          {stage === 3 && selectedResult && (
            <section className="space-y-5">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-xs font-medium text-[#2ee59d]">
                    <span>STEP 3 · 실제 도로 & 언덕 체험</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/[0.05] text-[#9aa3b2] border border-white/[0.08]">
                      {routeSourceBadge}
                    </span>
                  </div>
                  <h2 className="mt-1 text-2xl sm:text-3xl font-bold tracking-[-0.025em]">
                    {originLabel} → {selectedResult.gym.name}
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={() => setStage(2)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/[0.04] border border-white/[0.08] text-xs font-medium text-[#cfd6e3] hover:text-white cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  헬스장 다시 고르기
                </button>
              </div>

              {/* 후보 지점 전환 필 */}
              <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
                {results.map((r) => {
                  const active = r.gym.id === selectedResult.gym.id;
                  const isCustom = r.gym.rank === 0;
                  return (
                    <button
                      key={r.gym.id}
                      type="button"
                      onClick={() => {
                        setSelectedGymId(r.gym.id);
                        setWalkCompleted(false);
                        setWalkProgress(0);
                      }}
                      className={`shrink-0 px-3.5 py-2 rounded-full text-xs font-semibold border transition-all cursor-pointer flex items-center gap-1.5 ${
                        active
                          ? "bg-[#f5f7fa] text-[#0b0d11] border-[#f5f7fa]"
                          : "bg-[#13161d] text-[#cfd6e3] border-white/[0.08] hover:border-white/20"
                      }`}
                    >
                      <span className={isCustom ? "text-[#2ee59d]" : "opacity-65"}>
                        {isCustom ? "내 헬스장" : `AI #${r.gym.rank}`}
                      </span>
                      <span>{r.gym.name}</span>
                    </button>
                  );
                })}
              </div>

              {/* 상단 주인공: 지도 위를 직접 걸으며 Lv.1 -> Lv.5 지쳐가는 실시간 3D 유령 */}
              <GymRouteMap
                origin={origin}
                originLabel={originLabel}
                stationCoord={stationCoord}
                stationLabel={stationLabel}
                results={results}
                selectedGymId={selectedResult.gym.id}
                onSelectGym={(id) => {
                  setSelectedGymId(id);
                  setWalkCompleted(false);
                  setWalkProgress(0);
                }}
                activeRunnerPoint={activeRunnerPoint}
                compact
                heightClass="h-[310px] sm:h-[370px]"
              />

              {/* 하단 동기화: 블렌더 3D 유령 클로즈업 + 고도 단면 스크러버 */}
              <GhostCharacterStage
                result={selectedResult}
                originLabel={originLabel}
                onActivePointChange={setActiveRunnerPoint}
                onWalkProgress={setWalkProgress}
                onWalkComplete={() => setWalkCompleted(true)}
              />

              {/* 게이트 4 해금 CTA — 도착 전엔 잠금, 도착 순간 열림! */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 pt-2">
                <p className="text-xs text-[#9aa3b2]">
                  {walkCompleted
                    ? "도착 완료! 이제 예상 기부금 영수증과 네이버 도보 길찾기 · AI 맹점 리포트를 확인할 수 있습니다."
                    : "유령이 헬스장까지 걸어가는 동안 의지력 변화를 확인해 보세요. (슬라이더로 직접 탐색 가능)"}
                </p>

                <button
                  type="button"
                  disabled={!walkCompleted}
                  onClick={handleUnlockReceipt}
                  className={`px-7 py-4 rounded-2xl font-bold text-sm inline-flex items-center justify-center gap-2 transition-all ${
                    walkCompleted
                      ? "bg-[#f5f7fa] text-[#0b0d11] hover:bg-white cursor-pointer shadow-[0_10px_30px_rgba(245,247,250,0.2)]"
                      : "bg-white/[0.05] text-[#646e80] border border-white/[0.07] cursor-not-allowed"
                  }`}
                >
                  {walkCompleted ? (
                    <>
                      내 기부금 영수증 열어보기
                      <ArrowRight className="w-4 h-4" />
                    </>
                  ) : (
                    <>
                      <Lock className="w-3.5 h-3.5" />
                      유령 걷기 진행 중 ({Math.round(walkProgress * 100)}%)
                    </>
                  )}
                </button>
              </div>
            </section>
          )}

          {/* ==================== STEP 4: 최종 유령 영수증 & 반전 대안 & AI 맹점 ==================== */}
          {stage === 4 && selectedResult && aiTop && bestSurvivor && (
            <section className="space-y-6">
              {/* 공유 링크로 진입한 친구를 위한 안내 배너 */}
              {isSharedView && (
                <div className="bg-[#13161d] border border-[#2ee59d]/25 rounded-2xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs text-[#cfd7e3]">
                    <span className="w-2 h-2 rounded-full bg-[#2ee59d]" />
                    <span>
                      친구가 공유한 검산 영수증을 보고 있습니다 (
                      <strong className="text-white">{originLabel}</strong> →{" "}
                      <strong className="text-[#2ee59d]">{selectedResult.gym.name}</strong>)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setIsSharedView(false);
                      setStage(1);
                      if (typeof window !== "undefined") {
                        window.history.replaceState({}, "", "/");
                      }
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    className="px-3.5 py-1.5 rounded-full bg-[#2ee59d] text-[#0b0d11] text-xs font-bold hover:opacity-90 cursor-pointer"
                  >
                    나도 내 집으로 30초 검산하기 →
                  </button>
                </div>
              )}

              {/* 상단 반전 요약 + 이전 단계 복귀 */}
              <div className="bg-[#13161d] border border-white/[0.08] rounded-[28px] p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                <div className="space-y-1.5">
                  <div className="text-xs font-medium text-[#2ee59d]">
                    STEP 4 · 최종 검산 결과 ({originLabel})
                  </div>
                  {customResult && selectedResult.gym.id === customResult.gym.id ? (
                    <h2 className="text-xl sm:text-2xl font-bold tracking-[-0.02em] leading-snug">
                      직접 고른{" "}
                      <span className="text-[#2ee59d]">
                        {customResult.gym.name}
                      </span>
                      은 생존율{" "}
                      <span className="tabular-nums">
                        {customResult.survivalRatePct}%
                      </span>{" "}
                      — AI 1위 {aiTop.gym.name}({aiTop.survivalRatePct}%)보다{" "}
                      <span className="text-[#2ee59d] tabular-nums">
                        {Math.abs(
                          aiTop.donatedCost - customResult.donatedCost
                        ).toLocaleString()}
                        원
                      </span>{" "}
                      {customResult.donatedCost <= aiTop.donatedCost
                        ? "더 아낍니다."
                        : "더 기부합니다."}
                    </h2>
                  ) : aiTop.gym.id === bestSurvivor.gym.id ? (
                    <h2 className="text-xl sm:text-2xl font-bold tracking-[-0.02em] leading-snug">
                      이 위치에서는 AI 1위{" "}
                      <span className="text-[#2ee59d]">{aiTop.gym.name}</span>이
                      동선까지 가장 유리합니다.
                    </h2>
                  ) : (
                    <h2 className="text-xl sm:text-2xl font-bold tracking-[-0.02em] leading-snug">
                      AI 1위{" "}
                      <span className="text-[#ff5a36]">{aiTop.gym.name}</span>{" "}
                      등록하면{" "}
                      <span className="text-[#ff5a36] tabular-nums">
                        {aiTop.donatedCost.toLocaleString()}원 기부
                      </span>
                      <br className="hidden sm:block" />— 대신{" "}
                      {bestSurvivor.gym.rank === 0
                        ? "내 헬스장"
                        : `AI ${bestSurvivor.gym.rank}위`}{" "}
                      <span className="text-[#2ee59d]">
                        {bestSurvivor.gym.name}
                      </span>
                      은{" "}
                      <span className="text-[#2ee59d] tabular-nums">
                        {savingsVsAiTop.toLocaleString()}원
                      </span>{" "}
                      아낍니다.
                    </h2>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {selectedResult.gym.id !== bestSurvivor.gym.id && (
                    <button
                      type="button"
                      onClick={() => setSelectedGymId(bestSurvivor.gym.id)}
                      className="px-4 py-2.5 rounded-full bg-[#f5f7fa] text-[#0b0d11] text-xs font-bold hover:bg-white cursor-pointer"
                    >
                      생존 1위 영수증 보기
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setWalkCompleted(false);
                      setStage(3);
                    }}
                    className="px-4 py-2.5 rounded-full bg-white/[0.05] text-[#cfd6e3] border border-white/[0.09] text-xs font-semibold hover:text-white cursor-pointer"
                  >
                    언덕 다시 걷기
                  </button>
                  <button
                    type="button"
                    onClick={() => setStage(2)}
                    className="px-4 py-2.5 rounded-full bg-white/[0.03] text-[#9aa3b2] border border-white/[0.07] text-xs font-medium hover:text-white cursor-pointer"
                  >
                    헬스장 바꾸기
                  </button>
                  <button
                    type="button"
                    onClick={() => setStage(1)}
                    className="px-4 py-2.5 rounded-full bg-white/[0.03] text-[#9aa3b2] border border-white/[0.07] text-xs font-medium hover:text-white cursor-pointer"
                  >
                    내 집 바꾸기
                  </button>
                </div>
              </div>

              {/* 2단 Bento: 좌 3D 유령 영수증 / 우 AI 맹점 팩트체크 */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* 좌 6칸: 공유하고 싶은 블렌더 3D 유령 영수증 카드 */}
                <div className="relative overflow-hidden lg:col-span-6 bg-[#13161d] border border-white/[0.08] rounded-[28px] p-6 flex flex-col justify-between gap-6">
                  {/* 우측 상단 공식 인증 회전 도장 스탬프 */}
                  <div
                    aria-hidden="true"
                    className={`pointer-events-none select-none absolute top-5 right-5 rotate-[-10deg] rounded-xl border-2 px-3 py-1.5 text-center ${
                      donationInsight?.isSurvivor
                        ? "border-[#2ee59d]/75 bg-[#2ee59d]/10 text-[#2ee59d]"
                        : "border-[#ff5a36]/75 bg-[#ff5a36]/10 text-[#ff5a36]"
                    }`}
                  >
                    <div className="text-[11px] font-extrabold tracking-tight leading-none">
                      {donationInsight?.isSurvivor
                        ? "갓생 생존 인증"
                        : receiptStage.level >= 4
                          ? "명예 기부천사"
                          : "유령회원 경보"}
                    </div>
                    <div className="mt-0.5 text-[9px] font-semibold opacity-85 tabular-nums">
                      생존 {selectedResult.survivalRatePct}%
                    </div>
                  </div>

                  <div className="space-y-5">
                    <div className="flex items-center gap-4 pb-5 border-b border-dashed border-white/[0.12] pr-24">
                      <div className="relative w-20 h-20 flex items-center justify-center shrink-0">
                        <div
                          className="absolute inset-1 rounded-full blur-xl opacity-80"
                          style={{ backgroundColor: receiptStage.glow }}
                        />
                        <img
                          src={receiptStage.imageSrc}
                          alt={receiptStage.shortTitle}
                          className="relative w-full h-full object-contain"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] text-[#646e80]">
                          {selectedResult.gym.rank === 0
                            ? "내가 직접 지정한 헬스장"
                            : `AI #${selectedResult.gym.rank} · ${selectedResult.gym.regionLabel}`}
                        </div>
                        <div className="text-lg font-bold tracking-tight truncate">
                          {selectedResult.gym.name}
                        </div>
                        <span
                          className="mt-1 inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold"
                          style={{
                            backgroundColor: `${receiptStage.accent}1f`,
                            color: receiptStage.accent,
                          }}
                        >
                          {receiptStage.shortTitle} · 생존율{" "}
                          {selectedResult.survivalRatePct}%
                        </span>
                      </div>
                    </div>

                    {/* 인라인 기간 퀵 토글 */}
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-[#9aa3b2]">등록 기간 기준</span>
                      <div className="flex gap-1">
                        {[1, 3, 6, 12].map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => {
                              setMonths(m);
                              runSimulation({ nextMonths: m });
                            }}
                            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer transition-colors ${
                              months === m
                                ? "bg-[#f5f7fa] text-[#0b0d11]"
                                : "bg-white/[0.04] text-[#9aa3b2] hover:text-white"
                            }`}
                          >
                            {m}개월
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#9aa3b2]">
                          총 결제 예정 ({months}개월 ·{" "}
                          <span className="text-[#cfd6e3]">
                            {isCustomFee ? "직접 입력 회비" : "평균 시세 기준"}
                          </span>
                          )
                        </span>
                        <span className="font-semibold tabular-nums">
                          {selectedResult.totalMembershipCost.toLocaleString()}원
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#9aa3b2]">예상 이탈 시점</span>
                        <span className="font-semibold text-white">
                          {selectedResult.quitWeek
                            ? `등록 ${selectedResult.quitWeek}주차`
                            : "완주 가능"}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#9aa3b2]">실제 1회 출석 단가</span>
                        <span className="font-semibold tabular-nums text-white">
                          {selectedResult.costPerActualVisit.toLocaleString()}원{" "}
                          <span className="text-[#646e80] font-normal">
                            ({selectedResult.expectedVisits}/
                            {selectedResult.plannedVisits}회)
                          </span>
                        </span>
                      </div>
                    </div>

                    <div className="pt-4 border-t border-dashed border-white/[0.1] space-y-2">
                      {selectedResult.penalties.map((p) => (
                        <div
                          key={p.label}
                          className="flex items-center justify-between text-xs"
                        >
                          <div className="min-w-0 pr-2">
                            <span className="text-[#cfd6e3] font-medium">
                              {p.label}
                            </span>
                            <span className="ml-2 text-[#646e80]">{p.detail}</span>
                          </div>
                          <span className="font-semibold tabular-nums text-[#ff5a36] shrink-0">
                            -{p.hpDrop} HP
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="pt-5 border-t border-white/[0.08] flex items-baseline justify-between">
                      <span className="text-xs font-medium text-[#9aa3b2]">
                        예상 미출석 기부금
                      </span>
                      <span
                        className={`text-3xl font-bold tabular-nums tracking-tight ${
                          donationInsight?.isSurvivor
                            ? "text-[#2ee59d]"
                            : "text-[#ff5a36]"
                        }`}
                      >
                        {selectedResult.donatedCost.toLocaleString()}
                        <span className="text-sm font-medium ml-0.5">원</span>
                      </span>
                    </div>

                    {/* 기부금 체감 환산 + 맞춤 3D 미니 일러스트 3종 */}
                    {donationInsight && (
                      <div
                        className={`rounded-2xl p-4 space-y-3 border ${
                          donationInsight.isSurvivor
                            ? "bg-[#0e1117] border-[#2ee59d]/20"
                            : "bg-[#0e1117] border-[#ff5a36]/20"
                        }`}
                      >
                        <div className="space-y-0.5">
                          <div
                            className={`text-xs font-bold ${
                              donationInsight.isSurvivor
                                ? "text-[#2ee59d]"
                                : "text-[#ff9b85]"
                            }`}
                          >
                            {donationInsight.headline}
                          </div>
                          <p className="text-[11px] text-[#7d8798]">
                            {donationInsight.subline}
                          </p>
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                          {donationInsight.items.map((item) => (
                            <div
                              key={item.id}
                              className="rounded-2xl bg-[#13161d] border border-white/[0.06] p-2.5 flex flex-col items-center text-center gap-1.5"
                            >
                              <img
                                src={item.imageSrc}
                                alt={item.label}
                                className="w-12 h-12 rounded-xl object-cover"
                              />
                              <div className="text-[10px] text-[#8e98a8] leading-tight">
                                {item.label}
                              </div>
                              <div className="text-sm font-extrabold tabular-nums text-[#f5f7fa]">
                                {item.countText}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 원클릭 PNG 영수증 저장 + 공유 링크 + 네이버 도보 길찾기 + 텍스트 복사 */}
                  <div className="space-y-2.5">
                    <button
                      type="button"
                      disabled={savingReceipt}
                      onClick={handleDownloadReceiptPng}
                      className="w-full py-3.5 px-4 rounded-2xl bg-[#f5f7fa] text-[#0b0d11] font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 hover:bg-white transition-all shadow-[0_10px_28px_rgba(245,247,250,0.14)] cursor-pointer disabled:opacity-60"
                    >
                      {savingReceipt ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          고화질 영수증 카드 생성 중...
                        </>
                      ) : savedReceipt ? (
                        <>
                          <Check className="w-4 h-4 text-[#0e7a4e]" />
                          영수증 이미지(PNG) 저장 완료!
                        </>
                      ) : (
                        <>
                          <Download className="w-4 h-4" />
                          공유용 영수증 이미지(PNG) 저장
                        </>
                      )}
                    </button>

                    {/* 저장·알림 액션: 보관함 저장 + 3주차 캘린더 리마인더(.ics) */}
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleWatchlist(selectedResult)}
                        className={`py-2.5 px-3 rounded-xl font-semibold text-[11px] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer border ${
                          isGymSaved(selectedResult.gym.id)
                            ? "bg-[#2ee59d]/15 text-[#2ee59d] border-[#2ee59d]/35"
                            : "bg-white/[0.06] text-white border-white/[0.09] hover:bg-white/[0.1]"
                        }`}
                      >
                        {isGymSaved(selectedResult.gym.id) ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            보관함에 저장됨
                          </>
                        ) : (
                          <>
                            <Bookmark className="w-3.5 h-3.5 text-[#2ee59d]" />
                            후보 보관함에 저장
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const shareUrl =
                            typeof window !== "undefined"
                              ? window.location.href
                              : "https://ghost-gym-ashy.vercel.app/";
                          downloadGhostReminderIcs({
                            gymName: selectedResult.gym.name,
                            originLabel,
                            survivalRatePct: selectedResult.survivalRatePct,
                            donatedCost: selectedResult.donatedCost,
                            shareUrl,
                          });
                        }}
                        className="py-2.5 px-3 rounded-xl bg-white/[0.06] text-white border border-white/[0.09] font-semibold text-[11px] inline-flex items-center justify-center gap-1.5 hover:bg-white/[0.1] transition-colors cursor-pointer"
                      >
                        <CalendarPlus className="w-3.5 h-3.5 text-[#2ee59d]" />
                        3주차 알림(.ics)
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={handleCopyShareLink}
                        className="py-2.5 px-2.5 rounded-xl bg-white/[0.06] text-white border border-white/[0.09] font-semibold text-[11px] inline-flex items-center justify-center gap-1 hover:bg-white/[0.1] transition-colors cursor-pointer"
                      >
                        {copiedLink ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[#2ee59d]" />
                            링크 복사됨
                          </>
                        ) : (
                          <>
                            <Link2 className="w-3.5 h-3.5" />
                            결과 링크
                          </>
                        )}
                      </button>

                      <a
                        href={buildNaverWalkUrl(
                          origin,
                          originLabel,
                          selectedResult.gym.coord,
                          selectedResult.gym.name
                        )}
                        target="_blank"
                        rel="noreferrer"
                        className="py-2.5 px-2.5 rounded-xl bg-white/[0.06] text-white border border-white/[0.09] font-semibold text-[11px] inline-flex items-center justify-center gap-1 hover:bg-white/[0.1] transition-colors"
                      >
                        <Navigation className="w-3.5 h-3.5 text-[#2ee59d]" />
                        네이버 도보
                      </a>

                      <button
                        type="button"
                        onClick={handleCopyVerdict}
                        className="py-2.5 px-2.5 rounded-xl bg-white/[0.06] text-white border border-white/[0.09] font-semibold text-[11px] inline-flex items-center justify-center gap-1 hover:bg-white/[0.1] transition-colors cursor-pointer"
                      >
                        {copied ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[#2ee59d]" />
                            복사됨
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            텍스트 복사
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                {/* 우 6칸: AI 맹점 팩트체크 */}
                <div className="lg:col-span-6 bg-[#13161d] border border-white/[0.08] rounded-[28px] p-6 flex flex-col justify-between gap-6">
                  <div className="space-y-5">
                    <div className="flex items-start justify-between gap-2 pb-4 border-b border-white/[0.07]">
                      <div>
                        <div className="text-[11px] font-medium text-[#ff5a36]">
                          AI 맹점 팩트체크
                        </div>
                        <h3 className="mt-0.5 text-lg font-bold tracking-tight">
                          AI {dataset.audit.modelCount}개 모델 답변에서 빠진 것
                        </h3>
                      </div>
                      <span className="text-[11px] text-[#646e80] tabular-nums">
                        {dataset.week}
                      </span>
                    </div>

                    <div className="space-y-3.5">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-[#cfd6e3] font-medium">
                            시설 · 24시 · 기구 · 가격 언급
                          </span>
                          <span className="font-bold tabular-nums text-white">
                            {dataset.audit.facilityKeywordHits}회
                          </span>
                        </div>
                        <div className="h-2.5 w-full bg-white/[0.05] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#f5f7fa] rounded-full"
                            style={{ width: `${facilityBarPct}%` }}
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-[#ff9b85] font-medium">
                            언덕 · 경사도 · 귀가 동선 우회 언급
                          </span>
                          <span className="font-bold tabular-nums text-[#ff5a36]">
                            {dataset.audit.terrainKeywordHits}회
                          </span>
                        </div>
                        <div className="h-2.5 w-full bg-[#ff5a36]/12 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#ff5a36] rounded-full"
                            style={{ width: `${terrainBarPct}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] text-[#9aa3b2]">
                        <span>
                          {selectedResult.gym.rank === 0
                            ? `비교 기준 AI 1위(${aiTop.gym.name})의 실제 추천 문장`
                            : `${selectedResult.gym.name}에 대한 AI 실제 추천 문장`}
                        </span>
                        {(selectedResult.gym.rank === 0
                          ? aiTop.gym.mentions4w
                          : selectedResult.gym.mentions4w) ? (
                          <span className="text-[#2ee59d] font-medium tabular-nums">
                            4주간{" "}
                            {selectedResult.gym.rank === 0
                              ? aiTop.gym.mentions4w
                              : selectedResult.gym.mentions4w}
                            /
                            {(selectedResult.gym.rank === 0
                              ? aiTop.gym.trials4w
                              : selectedResult.gym.trials4w) || 24}
                            회 언급
                          </span>
                        ) : null}
                      </div>
                      <blockquote className="text-xs leading-relaxed text-[#cfd6e3] bg-[#0b0d11] border border-white/[0.06] rounded-2xl p-4">
                        &ldquo;
                        {selectedResult.gym.rank === 0
                          ? aiTop.gym.aiReason
                          : selectedResult.gym.aiReason}
                        &rdquo;
                      </blockquote>
                    </div>

                    {dataset.audit.topCitations.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-[11px] text-[#9aa3b2]">
                          AI가 인용한 실제 출처 원문 (디렉토리·블로그 비중{" "}
                          <strong className="text-white">
                            {dataset.audit.directoryOrBlogRatioPct}%
                          </strong>
                          )
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {dataset.audit.topCitations.map((c) => {
                            const href =
                              c.url && /^https?:\/\//i.test(c.url)
                                ? c.url
                                : `https://${c.domain}`;
                            return (
                              <a
                                key={`${c.domain}-${c.title ?? ""}`}
                                href={href}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] bg-[#0b0d11] border border-white/[0.07] hover:border-[#2ee59d]/35 rounded-full text-[#9aa3b2] hover:text-[#2ee59d] transition-colors"
                              >
                                <span>{c.domain}</span>
                                <span className="text-[#646e80]">{c.count}</span>
                                <ExternalLink className="w-2.5 h-2.5 opacity-70" />
                              </a>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-white/[0.07] text-xs">
                    <span className="text-[#646e80]">출처: GenRank.com</span>
                    <div className="flex flex-wrap items-center gap-3">
                      {selectedResult.gym.rank > 0 && (
                        <Link
                          href={`/gym/${encodeURIComponent(selectedResult.gym.id)}`}
                          className="font-medium text-[#9aa3b2] hover:text-white transition-colors"
                        >
                          지점 상세
                        </Link>
                      )}
                      <a
                        href={buildGenRankCategoryUrl(dataset.categoryKey)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-0.5 text-[#9aa3b2] hover:text-white transition-colors"
                      >
                        카테고리
                        <ArrowUpRight className="w-3 h-3" />
                      </a>
                      <a
                        href={buildGenRankRegionUrl(
                          dataset.categoryKey,
                          dataset.regionKey
                        )}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-0.5 text-[#9aa3b2] hover:text-white transition-colors"
                      >
                        권역 순위
                        <ArrowUpRight className="w-3 h-3" />
                      </a>
                      <a
                        href={buildGenRankEntityUrl(selectedResult.gym)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-[#f5f7fa] hover:text-[#2ee59d] transition-colors"
                      >
                        GenRank 원천 지점
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                </div>
              </div>

              {/* 후속 액션 1: A vs B 대안 헬스장 나란히 비교 */}
              {compareAlternative && (
                <GymComparePanel
                  primary={selectedResult}
                  alternative={compareAlternative}
                  origin={origin}
                  originLabel={originLabel}
                  months={months}
                  allCandidates={results}
                  onChangeAlternativeId={setCompareAltId}
                  onAdoptAlternative={(id) => {
                    setSelectedGymId(id);
                    scrollToFlowTop();
                  }}
                  onSaveGym={handleToggleWatchlist}
                  isSaved={isGymSaved}
                />
              )}

              {/* 후속 액션 2: 헬스 메이트 (2인 공평 헬스장 매칭) */}
              <HealthMatePanel
                regionKey={regionKey}
                regionLabel={dataset.regionLabel}
                categoryKey={categoryKey}
                homeA={origin}
                homeALabel={originLabel}
                monthlyFee={monthlyFee}
                months={months}
                initialFriendLabel={mateInviteState.friendLabel}
                initialFriendCoord={mateInviteState.friendCoord}
                autoRunOnMount={mateInviteState.autoRun}
              />

              {/* 전체 후보 비교 리스트 */}
              <div className="bg-[#13161d] border border-white/[0.08] rounded-[28px] overflow-hidden">
                <div className="px-6 py-4 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold">
                    {dataset.regionLabel} AI 추천 전체 비교
                    {customResult ? " (+ 내 헬스장)" : ""}
                  </h3>
                  <span className="text-[11px] text-[#646e80]">
                    질문: {dataset.questionText}
                  </span>
                </div>
                <div className="divide-y divide-white/[0.05]">
                  {results.map((r) => {
                    const active = r.gym.id === selectedResult.gym.id;
                    const rowStage = getGhostStageByHp(r.willpowerEnd);
                    const isCustom = r.gym.rank === 0;
                    return (
                      <div
                        key={r.gym.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => setSelectedGymId(r.gym.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedGymId(r.gym.id);
                          }
                        }}
                        className={`w-full px-6 py-4 flex items-center justify-between gap-4 text-left transition-colors cursor-pointer ${
                          active ? "bg-white/[0.05]" : "hover:bg-white/[0.025]"
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <img
                            src={rowStage.imageSrc}
                            alt={rowStage.shortTitle}
                            className="w-9 h-9 object-contain shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span
                                className={`text-xs font-semibold tabular-nums ${
                                  isCustom ? "text-[#2ee59d]" : "text-[#646e80]"
                                }`}
                              >
                                {isCustom ? "내 헬스장" : `AI #${r.gym.rank}`}
                              </span>
                              <span className="text-sm font-bold truncate">
                                {r.gym.name}
                              </span>
                            </div>
                            <div className="mt-0.5 text-xs text-[#9aa3b2]">
                              도보 {r.route.distanceM}m ({r.route.durationMin}분) ·
                              오르막 +{r.route.elevationGainM}m · 최대{" "}
                              {r.route.maxGradePct}%
                            </div>
                          </div>
                        </div>
                        <div className="text-right shrink-0 space-y-0.5">
                          <div
                            className="text-xs font-bold"
                            style={{ color: rowStage.accent }}
                          >
                            {rowStage.shortTitle}
                          </div>
                          <div className="text-[11px] tabular-nums text-[#646e80]">
                            기부 {r.donatedCost.toLocaleString()}원
                          </div>
                          {!isCustom && (
                            <a
                              href={buildGenRankEntityUrl(r.gym)}
                              target="_blank"
                              rel="noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-0.5 text-[10px] text-[#9aa3b2] hover:text-[#2ee59d]"
                            >
                              GenRank 원문
                              <ArrowUpRight className="w-2.5 h-2.5" />
                            </a>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>
          )}
        </div>

        {/* ==================== 첫 화면(/) SSR 실측 리포트 · 원문 근거 · 2인 매칭 · 보관함 ==================== */}
        {stage === 1 && (
          <>
            {benchmarkReport && (
              <HomeEvidenceBoard
                report={benchmarkReport}
                onSelectCampus={(slug) => {
                  const target = CAMPUS_PRESETS.find((c) => c.slug === slug);
                  if (target) {
                    void handleSelectCampus(target);
                    scrollToStart();
                  }
                }}
                onOpenCompareFromRow={(row) => {
                  void handleOpenCompareFromBenchmark(row);
                }}
              />
            )}

            <div
              ref={mateSectionRef}
              className="border-t border-white/[0.06] bg-[#0b0d11]"
            >
              <div className="max-w-5xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-8">
                <HealthMatePanel
                  regionKey={regionKey}
                  regionLabel={dataset.regionLabel}
                  categoryKey={categoryKey}
                  homeA={origin}
                  homeALabel={originLabel}
                  monthlyFee={monthlyFee}
                  months={months}
                  initialFriendLabel={mateInviteState.friendLabel}
                  initialFriendCoord={mateInviteState.friendCoord}
                  autoRunOnMount={mateInviteState.autoRun}
                />

                <SavedWatchlistPanel
                  variant="inline"
                  items={watchlist}
                  status={genrankStatus}
                  onRemove={handleRemoveWatchlist}
                  onLoadItem={handleLoadWatchlistItem}
                />
              </div>
            </div>
          </>
        )}
      </main>

      {/* 미니멀 푸터 (로컬 API 키 설정은 푸터 구석으로 숨김) */}
      <footer className="border-t border-white/[0.06] bg-[#0b0d11] py-8 mt-8">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 space-y-5">
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            {CAMPUS_PRESETS.map((c) => (
              <Link
                key={c.slug}
                href={`/campus/${c.slug}`}
                className="px-3 py-1.5 rounded-full bg-white/[0.03] border border-white/[0.06] text-[#9aa3b2] hover:text-white hover:border-white/20 transition-colors"
              >
                {c.shortName}
              </Link>
            ))}
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[11px] text-[#646e80]">
            <div>
              <strong className="text-[#cfd6e3] font-semibold">
                출처: GenRank.com
              </strong>{" "}
              (측정 {dataset.week}) · 보행 경로 TMAP / OSRM / 네이버 길찾기 · 지형
              고도 Open-Meteo DEM · AI 추천 순위는 생성형 AI 응답 언급 기준이며 시설
              공식 평가가 아닙니다.
            </div>
            <div className="shrink-0">
              <LocalApiKeyModal
                onKeySaved={(naverSaved) => {
                  if (naverSaved) window.location.reload();
                  else runSimulation({});
                }}
              />
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
