import { buildGenRankEntityUrl, buildGenRankRegionUrl } from "@/lib/genrank-links";
import {
  GhostSimulationResult,
  LatLng,
  SavedWatchlistItem,
} from "@/lib/types";

const STORAGE_KEY = "ghost-gym-watchlist-v1";
const MAX_ITEMS = 6;

export function loadWatchlist(): SavedWatchlistItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, MAX_ITEMS);
  } catch {
    return [];
  }
}

export function saveWatchlist(items: SavedWatchlistItem[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(items.slice(0, MAX_ITEMS))
    );
  } catch {
    // ignore storage quota errors
  }
}

export function makeWatchlistId(gymId: string, originLabel: string): string {
  return `${gymId}::${originLabel.trim().toLowerCase()}`;
}

export function buildWatchlistItem(params: {
  result: GhostSimulationResult;
  origin: LatLng;
  originLabel: string;
  monthlyFee: number;
  months: number;
  week: string;
}): SavedWatchlistItem {
  const { result, origin, originLabel, monthlyFee, months, week } = params;
  return {
    id: makeWatchlistId(result.gym.id, originLabel),
    gymId: result.gym.id,
    gymName: result.gym.name,
    gymRank: result.gym.rank,
    regionKey: result.gym.regionKey,
    regionLabel: result.gym.regionLabel,
    categoryKey: result.gym.categoryKey,
    origin,
    originLabel,
    gymCoord: result.gym.coord,
    monthlyFee,
    months,
    survivalRatePct: result.survivalRatePct,
    donatedCost: result.donatedCost,
    distanceM: result.route.distanceM,
    durationMin: result.route.durationMin,
    elevationGainM: result.route.elevationGainM,
    maxGradePct: result.route.maxGradePct,
    savedWeek: week,
    savedAt: new Date().toISOString(),
    genrankEntityUrl: buildGenRankEntityUrl(result.gym),
    genrankRegionUrl: buildGenRankRegionUrl(
      result.gym.categoryKey,
      result.gym.regionKey
    ),
  };
}

export function toggleWatchlistItem(
  current: SavedWatchlistItem[],
  item: SavedWatchlistItem
): { next: SavedWatchlistItem[]; added: boolean } {
  const exists = current.some((x) => x.id === item.id);
  if (exists) {
    const next = current.filter((x) => x.id !== item.id);
    saveWatchlist(next);
    return { next, added: false };
  }
  const next = [item, ...current].slice(0, MAX_ITEMS);
  saveWatchlist(next);
  return { next, added: true };
}

export function removeWatchlistItem(
  current: SavedWatchlistItem[],
  id: string
): SavedWatchlistItem[] {
  const next = current.filter((x) => x.id !== id);
  saveWatchlist(next);
  return next;
}
