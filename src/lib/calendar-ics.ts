/**
 * RFC-5545 캘린더(.ics) 리마인더 생성기
 * - 헬스장 등록 후 가장 이탈이 많이 일어나는 1주차(Day 7)와 3주차(Day 21)에
 *   사용자가 Apple 캘린더·Google 캘린더로 바로 알림을 받을 수 있게 생성합니다.
 */

export interface GhostReminderParams {
  gymName: string;
  originLabel: string;
  survivalRatePct: number;
  donatedCost: number;
  shareUrl: string;
  startDate?: Date;
}

function formatIcsUtc(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  );
}

function formatIcsLocalDate(date: Date, hourKst = 19, minuteKst = 0): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
    `T${pad(hourKst)}${pad(minuteKst)}00`
  );
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function addDays(base: Date, days: number): Date {
  const d = new Date(base.getTime());
  d.setDate(d.getDate() + days);
  return d;
}

export function buildGhostReminderIcs(params: GhostReminderParams): string {
  const now = params.startDate ?? new Date();
  const stamp = formatIcsUtc(now);
  const day7 = addDays(now, 7);
  const day21 = addDays(now, 21);

  const safeGym = escapeIcsText(params.gymName);
  const safeOrigin = escapeIcsText(params.originLabel);
  const donatedStr = `${params.donatedCost.toLocaleString("ko-KR")}원`;
  const urlLine = escapeIcsText(params.shareUrl);

  const events = [
    {
      uid: `ghost-gym-day7-${now.getTime()}@ghost-gym-ashy.vercel.app`,
      date: day7,
      summary: `[3주 뒤 유령회원] 1주차 습관 체크 — ${safeGym}`,
      description:
        `${safeOrigin} 출발 기준 예상 출석 생존율 ${params.survivalRatePct}% 구간입니다.\\n` +
        `첫 1주에 3번만 출석하면 3주차 이탈 확률이 크게 줄어듭니다.\\n` +
        `내 검산 영수증 다시 보기: ${urlLine}`,
    },
    {
      uid: `ghost-gym-day21-${now.getTime()}@ghost-gym-ashy.vercel.app`,
      date: day21,
      summary: `[유령회원 경보] 작심삼주 고비 — 오늘 안 가면 ${escapeIcsText(donatedStr)} 기부 시작`,
      description:
        `등록 3주차(Day 21)는 헬스장 출석이 가장 많이 끊기는 시점입니다.\\n` +
        `${safeGym}까지 딱 10분만 걸어 나가서 유령회원 탈출하세요!\\n` +
        `내 검산 결과 및 대안 다시 보기: ${urlLine}`,
    },
  ];

  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//GhostGym//3WeeksGhostMember//KO",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:3주 뒤 유령회원 탈출 알림",
    "X-WR-TIMEZONE:Asia/Seoul",
  ];

  for (const ev of events) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${ev.uid}`,
      `DTSTAMP:${stamp}`,
      `DTSTART;TZID=Asia/Seoul:${formatIcsLocalDate(ev.date, 19, 0)}`,
      `DTEND;TZID=Asia/Seoul:${formatIcsLocalDate(ev.date, 19, 30)}`,
      `SUMMARY:${ev.summary}`,
      `DESCRIPTION:${ev.description}`,
      `URL:${params.shareUrl}`,
      "BEGIN:VALARM",
      "TRIGGER:-PT30M",
      "ACTION:DISPLAY",
      `DESCRIPTION:${ev.summary}`,
      "END:VALARM",
      "END:VEVENT"
    );
  }

  lines.push("END:VCALENDAR");
  return `${lines.join("\r\n")}\r\n`;
}

export function downloadGhostReminderIcs(params: GhostReminderParams): void {
  if (typeof window === "undefined") return;
  const content = buildGhostReminderIcs(params);
  const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const safeFile = params.gymName
    .replace(/[^가-힣a-zA-Z0-9_-]/g, "")
    .slice(0, 18);
  a.href = url;
  a.download = `ghost-gym-3week-reminder-${safeFile || "gym"}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
