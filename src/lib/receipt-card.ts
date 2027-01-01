import type { GhostSimulationResult } from "./types";

export interface DonationEquivalent {
  id: string;
  label: string;
  unitPrice: number;
  unit: string;
  countText: string;
  imageSrc: string;
  accent: string;
}

export interface DonationInsight {
  isSurvivor: boolean;
  headline: string;
  subline: string;
  items: DonationEquivalent[];
}

export function getDonationInsight(
  donatedCost: number,
  totalMembershipCost: number
): DonationInsight {
  if (donatedCost <= 15000) {
    const saved = Math.max(0, totalMembershipCost - donatedCost);
    const shakers = Math.max(1, Math.round(saved / 35000));
    return {
      isSurvivor: true,
      headline: "기부 방어 성공 · 본전 뽑는 갓생 동선!",
      subline: `낭비되는 회비가 거의 없습니다. 아낀 회비로 프로틴 ${shakers}통 챙겨도 남아요.`,
      items: [
        {
          id: "protein",
          label: "방어한 회비 · 프로틴",
          unitPrice: 35000,
          unit: "통",
          countText: `${shakers}통`,
          imageSrc: "/images/donate-protein.jpg",
          accent: "#2ee59d",
        },
        {
          id: "coffee",
          label: "아이스 아메리카노",
          unitPrice: 4500,
          unit: "잔",
          countText: `${Math.max(1, Math.round(saved / 4500))}잔`,
          imageSrc: "/images/donate-coffee.jpg",
          accent: "#2ee59d",
        },
        {
          id: "chicken",
          label: "득근 후 치킨 보상",
          unitPrice: 22000,
          unit: "마리",
          countText: `${(saved / 22000).toFixed(1)}마리`,
          imageSrc: "/images/donate-chicken.jpg",
          accent: "#2ee59d",
        },
      ],
    };
  }

  const chickens = donatedCost / 22000;
  const coffees = Math.max(1, Math.round(donatedCost / 4500));
  const gukbaps = Math.max(1, Math.round(donatedCost / 10000));

  const chickenText =
    chickens >= 10 ? `${Math.round(chickens)}마리` : `${chickens.toFixed(1)}마리`;

  return {
    isSurvivor: false,
    headline: `치킨 ${chickenText} · 아메리카노 ${coffees}잔을 헬스장에 기부 예정`,
    subline: "가기 싫은 언덕 한 번 때문에 이만큼이 허공으로 사라집니다.",
    items: [
      {
        id: "chicken",
        label: "치킨",
        unitPrice: 22000,
        unit: "마리",
        countText: chickenText,
        imageSrc: "/images/donate-chicken.jpg",
        accent: "#ff8b73",
      },
      {
        id: "coffee",
        label: "아이스 아메리카노",
        unitPrice: 4500,
        unit: "잔",
        countText: `${coffees}잔`,
        imageSrc: "/images/donate-coffee.jpg",
        accent: "#c5cdd9",
      },
      {
        id: "gukbap",
        label: "뜨끈한 국밥",
        unitPrice: 10000,
        unit: "그릇",
        countText: `${gukbaps}그릇`,
        imageSrc: "/images/donate-gukbap.jpg",
        accent: "#ffb86c",
      },
    ],
  };
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawZigzagEdge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  teeth: number,
  height: number,
  direction: "up" | "down"
) {
  const step = width / teeth;
  ctx.beginPath();
  ctx.moveTo(x, y);
  for (let i = 0; i < teeth; i++) {
    const midX = x + i * step + step / 2;
    const endX = x + (i + 1) * step;
    const peakY = direction === "up" ? y - height : y + height;
    ctx.lineTo(midX, peakY);
    ctx.lineTo(endX, y);
  }
  ctx.closePath();
  ctx.fill();
}

export interface ReceiptCardExportInput {
  result: GhostSimulationResult;
  originLabel: string;
  months: number;
  isCustomFee: boolean;
  genrankWeek: string;
  stageTitle: string;
  stageLevel: number;
  stageAccent: string;
  stageImageSrc: string;
}

export async function downloadReceiptPng(
  input: ReceiptCardExportInput
): Promise<string> {
  const {
    result,
    originLabel,
    months,
    isCustomFee,
    genrankWeek,
    stageTitle,
    stageLevel,
    stageAccent,
    stageImageSrc,
  } = input;

  const insight = getDonationInsight(
    result.donatedCost,
    result.totalMembershipCost
  );

  const W = 1080;
  const H = 1350;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable");

  const fontStack =
    '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Pretendard", "Noto Sans KR", sans-serif';

  // 1. Deep Obsidian Outer Backdrop with ambient glow
  ctx.fillStyle = "#0b0d11";
  ctx.fillRect(0, 0, W, H);

  const aura = ctx.createRadialGradient(W * 0.25, 290, 20, W * 0.25, 290, 420);
  aura.addColorStop(
    0,
    insight.isSurvivor ? "rgba(46,229,157,0.18)" : "rgba(255,90,54,0.20)"
  );
  aura.addColorStop(1, "rgba(11,13,17,0)");
  ctx.fillStyle = aura;
  ctx.fillRect(0, 0, W, H);

  // 2. Main Dark Receipt Paper Card with Zigzag Thermal Edges
  const cardX = 68;
  const cardY = 66;
  const cardW = W - 136;
  const cardH = H - 132;

  ctx.fillStyle = "#13161d";
  ctx.fillRect(cardX, cardY, cardW, cardH);
  drawZigzagEdge(ctx, cardX, cardY, cardW, 30, 14, "up");
  drawZigzagEdge(ctx, cardX, cardY + cardH, cardW, 30, 14, "down");

  // Subtle side borders
  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cardX, cardY);
  ctx.lineTo(cardX, cardY + cardH);
  ctx.moveTo(cardX + cardW, cardY);
  ctx.lineTo(cardX + cardW, cardY + cardH);
  ctx.stroke();

  // 3. Receipt Header
  const padX = cardX + 56;
  const innerW = cardW - 112;
  let y = cardY + 58;

  ctx.fillStyle = "#8e98a8";
  ctx.font = `600 22px ${fontStack}`;
  ctx.fillText("3주 뒤 유령회원 · 실측 기부금 영수증", padX, y);

  ctx.textAlign = "right";
  ctx.fillStyle = "#646e80";
  ctx.font = `500 20px ${fontStack}`;
  ctx.fillText(`출처: GenRank.com (${genrankWeek})`, cardX + cardW - 56, y);
  ctx.textAlign = "left";

  y += 28;
  ctx.strokeStyle = "rgba(255,255,255,0.12)";
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(padX + innerW, y);
  ctx.stroke();
  ctx.setLineDash([]);

  // 4. Ghost 3D Mascot + Gym Identity + Rotated Stamp Seal
  y += 38;
  const ghostImg = await loadImage(stageImageSrc);
  const iconImgs = await Promise.all(
    insight.items.map((item) => loadImage(item.imageSrc))
  );

  // Soft glow behind ghost
  const gGlow = ctx.createRadialGradient(
    padX + 95,
    y + 95,
    10,
    padX + 95,
    y + 95,
    110
  );
  gGlow.addColorStop(
    0,
    insight.isSurvivor ? "rgba(46,229,157,0.34)" : "rgba(255,90,54,0.34)"
  );
  gGlow.addColorStop(1, "rgba(19,22,29,0)");
  ctx.fillStyle = gGlow;
  ctx.beginPath();
  ctx.arc(padX + 95, y + 95, 110, 0, Math.PI * 2);
  ctx.fill();

  if (ghostImg) {
    ctx.drawImage(ghostImg, padX + 5, y + 5, 180, 180);
  }

  const infoX = padX + 212;
  ctx.fillStyle = "#8e98a8";
  ctx.font = `600 22px ${fontStack}`;
  const rankTag =
    result.gym.rank === 0
      ? "직접 지정한 내 헬스장"
      : `AI 추천 ${result.gym.rank}위 · ${result.gym.regionLabel}`;
  ctx.fillText(rankTag, infoX, y + 36);

  ctx.fillStyle = "#f5f7fa";
  ctx.font = `800 40px ${fontStack}`;
  const gymName =
    result.gym.name.length > 15
      ? `${result.gym.name.slice(0, 14)}…`
      : result.gym.name;
  ctx.fillText(gymName, infoX, y + 92);

  // Stage pill
  const pillText = `Lv.${stageLevel} ${stageTitle} · 생존율 ${result.survivalRatePct}%`;
  ctx.font = `700 22px ${fontStack}`;
  const pillW = Math.min(innerW - 220, ctx.measureText(pillText).width + 36);
  drawRoundedRect(ctx, infoX, y + 114, pillW, 44, 22);
  ctx.fillStyle = `${stageAccent}26`;
  ctx.fill();
  ctx.fillStyle = stageAccent;
  ctx.fillText(pillText, infoX + 18, y + 143);

  // Rotated Official Stamp Seal on top-right
  ctx.save();
  ctx.translate(cardX + cardW - 142, y + 74);
  ctx.rotate(-0.18);
  const stampColor = insight.isSurvivor ? "#2ee59d" : "#ff5a36";
  ctx.strokeStyle = stampColor;
  ctx.lineWidth = 4;
  drawRoundedRect(ctx, -84, -36, 168, 72, 14);
  ctx.stroke();
  ctx.fillStyle = `${stampColor}18`;
  ctx.fill();
  ctx.textAlign = "center";
  ctx.fillStyle = stampColor;
  ctx.font = `800 21px ${fontStack}`;
  ctx.fillText(
    insight.isSurvivor ? "갓생 생존 인증" : stageLevel >= 4 ? "명예 기부천사" : "유령회원 경보",
    0,
    -2
  );
  ctx.font = `600 15px ${fontStack}`;
  ctx.fillText(`3주 생존 ${result.survivalRatePct}%`, 0, 22);
  ctx.restore();
  ctx.textAlign = "left";

  // 5. Route & Slope Summary Strip
  y += 214;
  drawRoundedRect(ctx, padX, y, innerW, 88, 22);
  ctx.fillStyle = "#0e1117";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.07)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = "#cfd7e3";
  ctx.font = `700 23px ${fontStack}`;
  const routeTitle = `${originLabel}  →  ${gymName}`;
  ctx.fillText(routeTitle, padX + 26, y + 36);

  ctx.fillStyle = "#9aa3b2";
  ctx.font = `500 20px ${fontStack}`;
  ctx.fillText(
    `도보 ${result.route.distanceM.toLocaleString()}m (${result.route.durationMin}분) · 누적 오르막 +${result.route.elevationGainM}m · 최대 경사 ${result.route.maxGradePct}%`,
    padX + 26,
    y + 68
  );

  // 6. Key Financial & Quit Metrics
  y += 126;
  const rows: [string, string, string?][] = [
    [
      `결제 예정 (${months}개월 · ${isCustomFee ? "직접 입력 회비" : "평균 시세"})`,
      `${result.totalMembershipCost.toLocaleString()}원`,
    ],
    [
      "예상 이탈 시점",
      result.quitWeek ? `등록 ${result.quitWeek}주차 이탈` : "전 기간 완주 가능",
    ],
    [
      "실제 1회 출석 단가",
      `${result.costPerActualVisit.toLocaleString()}원 (${result.expectedVisits}/${result.plannedVisits}회)`,
    ],
  ];

  for (const [label, val] of rows) {
    ctx.fillStyle = "#9aa3b2";
    ctx.font = `500 23px ${fontStack}`;
    ctx.fillText(label, padX, y);
    ctx.textAlign = "right";
    ctx.fillStyle = "#f5f7fa";
    ctx.font = `700 24px ${fontStack}`;
    ctx.fillText(val, padX + innerW, y);
    ctx.textAlign = "left";
    y += 42;
  }

  // Dashed divider + top 3 HP drops
  y += 6;
  ctx.strokeStyle = "rgba(255,255,255,0.10)";
  ctx.setLineDash([7, 7]);
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(padX + innerW, y);
  ctx.stroke();
  ctx.setLineDash([]);
  y += 38;

  for (const p of result.penalties.slice(0, 3)) {
    ctx.fillStyle = "#cfd7e3";
    ctx.font = `600 21px ${fontStack}`;
    ctx.fillText(p.label, padX, y);

    ctx.fillStyle = "#6e7788";
    ctx.font = `500 19px ${fontStack}`;
    ctx.fillText(p.detail, padX + 190, y);

    ctx.textAlign = "right";
    ctx.fillStyle = "#ff5a36";
    ctx.font = `700 22px ${fontStack}`;
    ctx.fillText(`-${p.hpDrop} HP`, padX + innerW, y);
    ctx.textAlign = "left";
    y += 38;
  }

  // 7. Giant Donation Hero Total
  y += 14;
  ctx.strokeStyle = "rgba(255,255,255,0.12)";
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(padX + innerW, y);
  ctx.stroke();
  y += 58;

  ctx.fillStyle = "#9aa3b2";
  ctx.font = `600 24px ${fontStack}`;
  ctx.fillText("예상 미출석 기부금", padX, y - 6);

  ctx.textAlign = "right";
  ctx.fillStyle = insight.isSurvivor ? "#2ee59d" : "#ff5a36";
  ctx.font = `800 62px ${fontStack}`;
  ctx.fillText(`${result.donatedCost.toLocaleString()}원`, padX + innerW, y + 6);
  ctx.textAlign = "left";

  // 8. Fun Tangible Equivalents Strip (with 3D icons!)
  y += 42;
  drawRoundedRect(ctx, padX, y, innerW, 206, 26);
  ctx.fillStyle = "#0e1117";
  ctx.fill();
  ctx.strokeStyle = insight.isSurvivor
    ? "rgba(46,229,157,0.25)"
    : "rgba(255,90,54,0.22)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = insight.isSurvivor ? "#2ee59d" : "#ff9b85";
  ctx.font = `700 22px ${fontStack}`;
  ctx.fillText(insight.headline, padX + 26, y + 40);

  const colW = (innerW - 52) / 3;
  insight.items.forEach((item, idx) => {
    const cx = padX + 26 + idx * colW;
    const cy = y + 64;
    const img = iconImgs[idx];
    if (img) {
      ctx.save();
      drawRoundedRect(ctx, cx, cy, 102, 102, 22);
      ctx.clip();
      ctx.drawImage(img, cx, cy, 102, 102);
      ctx.restore();
    }
    ctx.fillStyle = "#8e98a8";
    ctx.font = `600 18px ${fontStack}`;
    ctx.fillText(item.label, cx + 116, cy + 40);

    ctx.fillStyle = "#f5f7fa";
    ctx.font = `800 30px ${fontStack}`;
    ctx.fillText(item.countText, cx + 116, cy + 82);
  });

  // 9. Clean Receipt Footer
  const footerY = cardY + cardH - 36;
  ctx.fillStyle = "#646e80";
  ctx.font = `500 18px ${fontStack}`;
  ctx.fillText(
    "실제 보행 경로·DEM 고도 기반 검산 · 3주 뒤 유령회원 (ghost-gym)",
    padX,
    footerY
  );
  ctx.textAlign = "right";
  ctx.fillText("GenRank 2027", padX + innerW, footerY);
  ctx.textAlign = "left";

  // Trigger download
  const safeName = result.gym.name
    .replace(/[^\w가-힣-]+/g, "_")
    .slice(0, 24);
  const filename = `3주뒤유령회원-영수증-${safeName}.png`;
  const dataUrl = canvas.toDataURL("image/png");
  const link = document.createElement("a");
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  return filename;
}
