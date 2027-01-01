import type { FitnessCategoryKey, GenRankGymEntity } from "@/lib/types";

const GENRANK_KO_BASE = "https://www.genrank.com/ko-kr";

/**
 * 카테고리 전체 순위 원천 페이지 (예: https://www.genrank.com/ko-kr/c/services-fitness-gyms)
 */
export function buildGenRankCategoryUrl(categoryKey: FitnessCategoryKey): string {
  return `${GENRANK_KO_BASE}/c/${encodeURIComponent(categoryKey)}`;
}

/**
 * 권역·질문별 순위 원천 페이지 (예: https://www.genrank.com/ko-kr/c/services-fitness-gyms/r/seoul-seodaemun)
 */
export function buildGenRankRegionUrl(
  categoryKey: FitnessCategoryKey,
  regionKey: string
): string {
  return `${GENRANK_KO_BASE}/c/${encodeURIComponent(categoryKey)}/r/${encodeURIComponent(regionKey)}`;
}

/**
 * 개별 엔티티(헬스장·PT·필라테스 지점) 원천 페이지
 * - 실제 GenRank 엔티티 slug가 있으면 `/ko-kr/e/{slug}`로 연결
 * - 사용자가 직접 추가한 커스텀 헬스장(rank === 0)은 해당 권역 순위 페이지로 연결
 */
export function buildGenRankEntityUrl(
  gym: Pick<GenRankGymEntity, "id" | "slug" | "rank" | "categoryKey" | "regionKey">
): string {
  const slug = gym.slug?.trim() || (gym.rank > 0 ? gym.id?.trim() : "");
  if (gym.rank > 0 && slug && !slug.startsWith("custom-")) {
    return `${GENRANK_KO_BASE}/e/${encodeURIComponent(slug)}`;
  }
  return buildGenRankRegionUrl(gym.categoryKey, gym.regionKey);
}
