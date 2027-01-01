export interface GhostStageMeta {
  level: 1 | 2 | 3 | 4 | 5;
  title: string;
  shortTitle: string;
  imageSrc: string;
  accent: string;
  glow: string;
  opacity: number;
  caption: string;
  mapBubble: string;
  hpRange: string;
}

export const GHOST_STAGES: GhostStageMeta[] = [
  {
    level: 1,
    title: "득근 생존자",
    shortTitle: "Lv.1 득근 생존자",
    imageSrc: "/images/ghost-lv1.png",
    accent: "#2ee59d",
    glow: "rgba(46, 229, 157, 0.28)",
    opacity: 1,
    caption: "집 앞 평지 컷, 덤벨이 가볍습니다",
    mapBubble: "평지 개꿀 · 출석 각",
    hpRange: "HP 80~100",
  },
  {
    level: 2,
    title: "헬스장 단골",
    shortTitle: "Lv.2 헬스장 단골",
    imageSrc: "/images/ghost-lv2.png",
    accent: "#5eead4",
    glow: "rgba(94, 234, 212, 0.24)",
    opacity: 0.96,
    caption: "땀 한 방울 정도는 감수할 만한 동선",
    mapBubble: "조금 걷지만 갈 만해",
    hpRange: "HP 65~79",
  },
  {
    level: 3,
    title: "작심삼주 위기",
    shortTitle: "Lv.3 작심삼주 위기",
    imageSrc: "/images/ghost-lv3.png",
    accent: "#ffb547",
    glow: "rgba(255, 181, 71, 0.26)",
    opacity: 0.92,
    caption: "언덕 중턱에서 집에 가고 싶어지는 중",
    mapBubble: "언덕 헥헥... 오늘만 쉴까?",
    hpRange: "HP 45~64",
  },
  {
    level: 4,
    title: "3주 뒤 유령회원",
    shortTitle: "Lv.4 3주 뒤 유령회원",
    imageSrc: "/images/ghost-lv4.png",
    accent: "#ff5a36",
    glow: "rgba(255, 90, 54, 0.30)",
    opacity: 0.84,
    caption: "덤벨은 내려놓고 회원권만 둥둥",
    mapBubble: "의지력 바닥 · 3주 컷 각",
    hpRange: "HP 25~44",
  },
  {
    level: 5,
    title: "명예 기부천사",
    shortTitle: "Lv.5 명예 기부천사",
    imageSrc: "/images/ghost-lv5.png",
    accent: "#ff7a5c",
    glow: "rgba(255, 122, 92, 0.34)",
    opacity: 0.78,
    caption: "영혼 탈출 완료 · 관장님 건물 올리세요",
    mapBubble: "영혼 탈출 · 명예 기부천사",
    hpRange: "HP 0~24",
  },
];

export function getGhostStageByHp(hp: number): GhostStageMeta {
  if (hp >= 80) return GHOST_STAGES[0];
  if (hp >= 65) return GHOST_STAGES[1];
  if (hp >= 45) return GHOST_STAGES[2];
  if (hp >= 25) return GHOST_STAGES[3];
  return GHOST_STAGES[4];
}
