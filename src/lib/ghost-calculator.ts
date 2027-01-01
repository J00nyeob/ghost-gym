import type {
  GenRankGymEntity,
  GhostGrade,
  GhostSimulationResult,
  SimulationInput,
  WalkRouteMetrics,
} from "@/lib/types";

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

/**
 * 실제 도보 거리, 지형 오르막·경사도, 지하철 하교/퇴근 동선 이탈도를 바탕으로
 * 헬스장 등록 후 3개월~연간 출석 생존율과 유령회원 기부금을 검산합니다.
 */
export function calculateGhostSimulation(
  gym: GenRankGymEntity,
  route: WalkRouteMetrics,
  input: SimulationInput
): GhostSimulationResult {
  const penalties: { label: string; detail: string; hpDrop: number }[] = [];
  let hp = 100;

  // 1. 도보 거리·시간 패널티 (편도 5분 이내 최적, 10분 초과 급감)
  const walkMin = route.durationMin;
  let walkDrop = 0;
  if (walkMin <= 4) {
    walkDrop = 4;
  } else if (walkMin <= 8) {
    walkDrop = Math.round(6 + (walkMin - 4) * 3.5);
  } else if (walkMin <= 14) {
    walkDrop = Math.round(20 + (walkMin - 8) * 5.2);
  } else {
    walkDrop = Math.round(Math.min(62, 51 + (walkMin - 14) * 2.4));
  }
  hp -= walkDrop;
  penalties.push({
    label: "도보 거리 마찰",
    detail: `편도 ${route.distanceM}m (약 ${walkMin.toFixed(1)}분)`,
    hpDrop: walkDrop,
  });

  // 2. 오르막·경사도 지형 패널티 (누적 상승 고도 + 최대 경사도)
  const gainPenalty = Math.round(route.elevationGainM * 0.75);
  const steepPenalty =
    route.maxGradePct >= 9
      ? 18
      : route.maxGradePct >= 6
        ? 11
        : route.maxGradePct >= 3.5
          ? 5
          : 0;
  const hillDrop = clamp(gainPenalty + steepPenalty, 0, 34);
  if (hillDrop > 0) {
    hp -= hillDrop;
    penalties.push({
      label: "언덕 · 경사도 하중",
      detail: `누적 오르막 +${route.elevationGainM}m · 최대 경사 ${route.maxGradePct.toFixed(1)}%`,
      hpDrop: hillDrop,
    });
  }

  // 3. 지하철/통학 귀가 동선 이탈 패널티
  const detour = route.detourFromStationM;
  let detourDrop = 0;
  if (detour > 150) {
    detourDrop = clamp(Math.round((detour - 150) / 45), 3, 22);
    hp -= detourDrop;
    penalties.push({
      label: "하교·퇴근 동선 이탈",
      detail: `역↔집 동선에서 ${detour}m 우회 필요`,
      hpDrop: detourDrop,
    });
  }

  // 4. 야간·비 오는 날 체감 패널티 (거리가 멀수록 체감 배수 증가)
  let habitDrop = 0;
  if (input.prefersEvening && walkMin >= 7) {
    habitDrop += 6;
  }
  if (input.rainSensitive && walkMin >= 6) {
    habitDrop += Math.min(10, Math.round(walkMin * 0.7));
  }
  if (habitDrop > 0) {
    hp -= habitDrop;
    penalties.push({
      label: "야간 · 우천 포기 계수",
      detail: [
        input.prefersEvening ? "밤 운동" : null,
        input.rainSensitive ? "비·추위 민감" : null,
      ]
        .filter(Boolean)
        .join(" + "),
      hpDrop: habitDrop,
    });
  }

  const willpowerEnd = clamp(Math.round(hp), 5, 96);
  // 생존율 = 남은 의지력 기반 (장기 등록일수록 후반 감쇠 소폭 반영)
  const durationDecay = input.months >= 12 ? 8 : input.months >= 6 ? 4 : 0;
  const survivalRatePct = clamp(willpowerEnd - durationDecay, 8, 94);
  const ghostProbabilityPct = 100 - survivalRatePct;

  // 이탈 예상 주차 계산
  let quitWeek: number | null = null;
  if (survivalRatePct < 72) {
    // 1.5주 ~ 9주 사이로 매핑
    const rawWeeks = 1.4 + (survivalRatePct / 72) * 7.2;
    quitWeek = Math.round(rawWeeks * 10) / 10;
  }

  const totalWeeks = Math.round(input.months * 4.33);
  const plannedVisits = Math.max(1, totalWeeks * input.weeklyGoal);
  const expectedVisits = Math.max(
    2,
    Math.round(plannedVisits * (survivalRatePct / 100))
  );

  const totalMembershipCost = input.monthlyFee * input.months;
  const donatedCost = Math.round(
    totalMembershipCost * ((100 - survivalRatePct) / 100)
  );
  const costPerActualVisit = Math.round(totalMembershipCost / expectedVisits);

  let grade: GhostGrade = "득근 생존자";
  if (survivalRatePct < 25) grade = "명예 기부천사";
  else if (survivalRatePct < 45) grade = "3주 뒤 유령회원";
  else if (survivalRatePct < 65) grade = "작심삼주 위기";
  else if (survivalRatePct < 80) grade = "헬스장 단골";

  let verdictHeadline = "";
  let verdictSubline = "";
  if (survivalRatePct >= 80) {
    verdictHeadline = `등록해도 살아남는 동선 (생존율 ${survivalRatePct}%)`;
    verdictSubline = `편도 ${walkMin.toFixed(0)}분·오르막 +${route.elevationGainM}m로 집 가는 길에 바로 들를 수 있습니다.`;
  } else if (survivalRatePct >= 60) {
    verdictHeadline = `초반 습관만 잡으면 유지 가능 (생존율 ${survivalRatePct}%)`;
    verdictSubline = `목표 대비 약 ${Math.round(donatedCost / 10000)}만 원 정도는 결석으로 흘릴 수 있는 거리입니다.`;
  } else if (survivalRatePct >= 40) {
    verdictHeadline = `${quitWeek}주차부터 발길이 뚝 끊길 거리`;
    verdictSubline = `${input.months}개월 결제 시 약 ${(donatedCost / 10000).toFixed(1)}만 원은 헬스장에 기부할 확률이 높습니다.`;
  } else {
    verdictHeadline = `AI ${gym.rank}위지만, 내 동선에선 ${quitWeek}주차 유령회원 확정`;
    verdictSubline = `1회 실제 출석당 ${costPerActualVisit.toLocaleString()}원 꼴 — 더 가까운 AI 추천 대안을 먼저 보세요.`;
  }

  return {
    gym,
    route,
    survivalRatePct,
    ghostProbabilityPct,
    quitWeek,
    willpowerStart: 100,
    willpowerEnd,
    expectedVisits,
    plannedVisits,
    totalMembershipCost,
    donatedCost,
    costPerActualVisit,
    grade,
    penalties,
    verdictHeadline,
    verdictSubline,
  };
}
