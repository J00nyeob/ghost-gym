export interface LatLng {
  lat: number;
  lng: number;
}

export type FitnessCategoryKey =
  | "services-fitness-gyms"
  | "services-fitness-pt"
  | "services-fitness-yoga";

export const FITNESS_CATEGORY_META: Record<
  FitnessCategoryKey,
  { label: string; shortLabel: string; defaultFee: number }
> = {
  "services-fitness-gyms": {
    label: "헬스장",
    shortLabel: "헬스장",
    defaultFee: 65000,
  },
  "services-fitness-pt": {
    label: "PT 스튜디오",
    shortLabel: "PT",
    defaultFee: 280000,
  },
  "services-fitness-yoga": {
    label: "요가 · 필라테스",
    shortLabel: "필라테스",
    defaultFee: 160000,
  },
};

export interface CampusPreset {
  slug: string;
  name: string;
  shortName: string;
  regionKey: string;
  regionLabel: string;
  subwayStation: string;
  subwayLine: string;
  campusCenter: LatLng;
  stationCoord: LatLng;
  hillNote: string;
  baseElevationM: number;
  adjacentNotice?: string;
}

export interface ResolvedLocationResult {
  query: string;
  origin: LatLng;
  originLabel: string;
  regionKey: string;
  regionLabel: string;
  stationCoord: LatLng;
  stationLabel: string;
  resolvedBy: "gemini+geo" | "smart-geo";
  isAdjacentFallback: boolean;
  notice?: string;
  supportedCategories: FitnessCategoryKey[];
}

export interface AiCitationItem {
  domain: string;
  title?: string;
  url?: string;
  type?: string;
  count: number;
}

export interface AiResponseAudit {
  modelCount: number;
  modelNames: string[];
  facilityKeywordHits: number; // 기구, 24시간, 시설, 가격, 트레이너 등
  terrainKeywordHits: number; // 언덕, 경사, 오르막, 도보 동선, 횡단보도 등
  totalCitations: number;
  directoryOrBlogRatioPct: number;
  topCitations: AiCitationItem[];
  sampleBlindspotQuote: string;
}

export interface GenRankGymEntity {
  id: string;
  slug?: string;
  name: string;
  rank: number;
  previousRank: number | null;
  score: number;
  mentions4w?: number;
  trials4w?: number;
  regionKey: string;
  regionLabel: string;
  categoryKey: FitnessCategoryKey;
  questionSlug: string;
  questionText: string;
  genrankUrl: string;
  week: string;
  address?: string;
  coord: LatLng;
  coordSource: "osm" | "kakao" | "address-osm" | "region-estimated";
  aiReason: string;
  citations: AiCitationItem[];
  coMentioned: { id: string; name: string }[];
  isFranchise: boolean;
  monthlyFeeEstimate?: number;
}

export interface ElevationPoint {
  distanceM: number;
  elevationM: number;
  gradePct: number;
  lat: number;
  lng: number;
}

export interface WalkRouteMetrics {
  distanceM: number;
  durationMin: number;
  elevationGainM: number;
  elevationLossM: number;
  maxGradePct: number;
  detourFromStationM: number;
  profile: ElevationPoint[];
  routeCoords: [number, number][]; // [lat, lng]
  routeSource: "tmap" | "osrm" | "naver" | "estimated";
  elevationSource: "open-meteo" | "estimated";
}

export type GhostGrade =
  | "득근 생존자"
  | "헬스장 단골"
  | "작심삼주 위기"
  | "3주 뒤 유령회원"
  | "명예 기부천사";

export interface GhostSimulationResult {
  gym: GenRankGymEntity;
  route: WalkRouteMetrics;
  survivalRatePct: number;
  ghostProbabilityPct: number;
  quitWeek: number | null;
  willpowerStart: number;
  willpowerEnd: number;
  expectedVisits: number;
  plannedVisits: number;
  totalMembershipCost: number;
  donatedCost: number;
  costPerActualVisit: number;
  grade: GhostGrade;
  penalties: {
    label: string;
    detail: string;
    hpDrop: number;
  }[];
  verdictHeadline: string;
  verdictSubline: string;
}

export interface SimulationInput {
  origin: LatLng;
  originLabel: string;
  stationCoord?: LatLng;
  stationLabel?: string;
  monthlyFee: number;
  months: number;
  weeklyGoal: number;
  prefersEvening: boolean;
  rainSensitive: boolean;
}

export interface GenRankRegionDataset {
  regionKey: string;
  regionLabel: string;
  categoryKey: FitnessCategoryKey;
  week: string;
  sourceMode: "live-api" | "cached-snapshot" | "demo-awaiting-key";
  fetchedAt: string;
  questionSlug: string;
  questionText: string;
  genrankRegionUrl: string;
  audit: AiResponseAudit;
  gyms: GenRankGymEntity[];
}

export interface HomeBenchmarkRow {
  campus: CampusPreset;
  categoryKey: FitnessCategoryKey;
  week: string;
  questionText: string;
  genrankCategoryUrl: string;
  genrankRegionUrl: string;
  aiTop: GhostSimulationResult;
  aiTopEntityUrl: string;
  bestSurvivor: GhostSimulationResult;
  bestSurvivorEntityUrl: string;
  survivalGainPct: number;
  donatedSavingsWon: number;
  audit: AiResponseAudit;
}

export interface HomeBenchmarkReport {
  latestWeek: string;
  totalRegionsAnalyzed: number;
  totalFacilityHits: number;
  totalTerrainHits: number;
  totalCitations: number;
  rows: HomeBenchmarkRow[];
  featuredCitations: (AiCitationItem & { regionLabel: string })[];
}

export interface SavedWatchlistItem {
  id: string;
  gymId: string;
  gymName: string;
  gymRank: number;
  regionKey: string;
  regionLabel: string;
  categoryKey: FitnessCategoryKey;
  origin: LatLng;
  originLabel: string;
  gymCoord: LatLng;
  monthlyFee: number;
  months: number;
  survivalRatePct: number;
  donatedCost: number;
  distanceM: number;
  durationMin: number;
  elevationGainM: number;
  maxGradePct: number;
  savedWeek: string;
  savedAt: string;
  genrankEntityUrl: string;
  genrankRegionUrl: string;
}

export interface MateMatchGymItem {
  gym: GenRankGymEntity;
  genrankEntityUrl: string;
  genrankRegionUrl: string;
  personA: GhostSimulationResult;
  personB: GhostSimulationResult;
  fairnessScore: number;
  minSurvivalPct: number;
  avgSurvivalPct: number;
  survivalGapPct: number;
  combinedDonatedCost: number;
}

export interface MateMatchResponse {
  regionKey: string;
  regionLabel: string;
  categoryKey: FitnessCategoryKey;
  week: string;
  questionText: string;
  genrankCategoryUrl: string;
  genrankRegionUrl: string;
  homeALabel: string;
  homeBLabel: string;
  aiTopMatch: MateMatchGymItem;
  fairestMatch: MateMatchGymItem;
  matches: MateMatchGymItem[];
}

export interface GenRankStatusResponse {
  latestWeek: string;
  cachedWeek: string;
  hasNewWeek: boolean;
  checkedAt: string;
  source: "live-runs-api" | "disk-cache";
  cachedRegionCount: number;
  nextScheduledCheckKst: string;
}
