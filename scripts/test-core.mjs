import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

// Node 22+/26 native TypeScript support lets us import pure TS modules directly
const {
  buildGenRankCategoryUrl,
  buildGenRankRegionUrl,
  buildGenRankEntityUrl,
} = await import(path.join(ROOT, "src/lib/genrank-links.ts"));

const { buildGhostReminderIcs } = await import(
  path.join(ROOT, "src/lib/calendar-ics.ts")
);

const { calculateGhostSimulation } = await import(
  path.join(ROOT, "src/lib/ghost-calculator.ts")
);

const { haversineM, calculateDetourFromStationM } = await import(
  path.join(ROOT, "src/lib/geo-engine.ts")
);

test("GenRank deep-link builders generate category, region, and individual entity URLs", () => {
  assert.equal(
    buildGenRankCategoryUrl("services-fitness-gyms"),
    "https://www.genrank.com/ko-kr/c/services-fitness-gyms"
  );
  assert.equal(
    buildGenRankRegionUrl("services-fitness-gyms", "seoul-seodaemun"),
    "https://www.genrank.com/ko-kr/c/services-fitness-gyms/r/seoul-seodaemun"
  );
  assert.equal(
    buildGenRankEntityUrl({
      id: "에이블짐-신촌점-seoul-seodaemun",
      slug: "에이블짐-신촌점-seoul-seodaemun",
      rank: 1,
      categoryKey: "services-fitness-gyms",
      regionKey: "seoul-seodaemun",
    }),
    "https://www.genrank.com/ko-kr/e/%EC%97%90%EC%9D%B4%EB%B8%94%EC%A7%90-%EC%8B%A0%EC%B4%8C%EC%A0%90-seoul-seodaemun"
  );
  // Custom user gym (rank 0) falls back to region rank page
  assert.equal(
    buildGenRankEntityUrl({
      id: "custom-user-gym",
      rank: 0,
      categoryKey: "services-fitness-gyms",
      regionKey: "seoul-gwanak",
    }),
    "https://www.genrank.com/ko-kr/c/services-fitness-gyms/r/seoul-gwanak"
  );
});

test("Calendar .ics generator creates valid RFC-5545 Day-7 and Day-21 reminders", () => {
  const ics = buildGhostReminderIcs({
    gymName: "에이블짐 신촌점",
    originLabel: "신촌 · 연대",
    survivalRatePct: 42,
    donatedCost: 226200,
    shareUrl: "https://ghost-gym-ashy.vercel.app/?share=1",
    startDate: new Date("2027-01-02T00:00:00Z"),
  });

  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /END:VCALENDAR\r\n$/);
  const eventCount = (ics.match(/BEGIN:VEVENT/g) || []).length;
  assert.equal(eventCount, 2, "Must emit both Day 7 and Day 21 events");
  assert.match(ics, /1주차 습관 체크/);
  assert.match(ics, /작심삼주 고비/);
  assert.match(ics, /TZID=Asia\/Seoul/);
  assert.match(ics, /BEGIN:VALARM/);
});

test("Ghost survival simulation separates flat near gyms from steep distant hills", () => {
  const baseGym = {
    id: "test-gym",
    name: "테스트 헬스장",
    rank: 1,
    previousRank: null,
    score: 80,
    regionKey: "seoul-seodaemun",
    regionLabel: "서울 서대문구",
    categoryKey: "services-fitness-gyms",
    questionSlug: "services-fitness-gyms--seoul-seodaemun",
    questionText: "신촌 헬스장 추천",
    genrankUrl: "https://www.genrank.com/ko-kr/c/services-fitness-gyms/r/seoul-seodaemun",
    week: "2026-12-27",
    coord: { lat: 37.556, lng: 126.937 },
    coordSource: "osm",
    aiReason: "테스트",
    citations: [],
    coMentioned: [],
    isFranchise: true,
  };

  const baseInput = {
    origin: { lat: 37.555, lng: 126.936 },
    originLabel: "신촌역",
    monthlyFee: 65000,
    months: 6,
    weeklyGoal: 4,
    prefersEvening: true,
    rainSensitive: true,
  };

  const easyRoute = {
    distanceM: 220,
    durationMin: 3,
    elevationGainM: 2,
    elevationLossM: 1,
    maxGradePct: 1.2,
    detourFromStationM: 40,
    profile: [],
    routeCoords: [],
    routeSource: "tmap",
    elevationSource: "open-meteo",
  };

  const steepRoute = {
    distanceM: 1280,
    durationMin: 16.5,
    elevationGainM: 48,
    elevationLossM: 5,
    maxGradePct: 10.4,
    detourFromStationM: 640,
    profile: [],
    routeCoords: [],
    routeSource: "tmap",
    elevationSource: "open-meteo",
  };

  const easy = calculateGhostSimulation(baseGym, easyRoute, baseInput);
  const steep = calculateGhostSimulation(baseGym, steepRoute, baseInput);

  assert.equal(easy.survivalRatePct + easy.ghostProbabilityPct, 100);
  assert.equal(steep.survivalRatePct + steep.ghostProbabilityPct, 100);
  assert.ok(easy.survivalRatePct >= 80, `Expected high survival, got ${easy.survivalRatePct}`);
  assert.ok(steep.survivalRatePct <= 25, `Expected ghost level survival, got ${steep.survivalRatePct}`);
  assert.ok(steep.donatedCost > easy.donatedCost * 3);
  assert.equal(easy.grade, "득근 생존자");
  assert.equal(steep.grade, "명예 기부천사");
});

test("Haversine distance and detour helpers produce sane positive meters", () => {
  const sinchon = { lat: 37.5551, lng: 126.9369 };
  const yonsei = { lat: 37.5612, lng: 126.9388 };
  const dist = haversineM(sinchon, yonsei);
  assert.ok(dist > 600 && dist < 800, `Unexpected distance: ${dist}`);
  const detour = calculateDetourFromStationM(yonsei, sinchon, sinchon);
  assert.equal(detour, 0);
});

test("GenRank cached snapshot contains 5 core Seoul benchmark regions with verbatim citations", () => {
  const cachePath = path.join(ROOT, "src/data/genrank-cache.json");
  const cache = JSON.parse(fs.readFileSync(cachePath, "utf8"));
  assert.ok(cache.latestWeek, "latestWeek must exist");
  const requiredRegions = [
    "services-fitness-gyms--seoul-seodaemun",
    "services-fitness-gyms--seoul-gwanak",
    "services-fitness-gyms--seoul-dongjak",
    "services-fitness-gyms--seoul-mapo",
    "services-fitness-gyms--seoul-gangnam",
  ];
  for (const key of requiredRegions) {
    const ds = cache.regions[key];
    assert.ok(ds, `Missing cached region: ${key}`);
    assert.ok(ds.gyms.length >= 5, `Expected >=5 gyms in ${key}`);
    assert.ok(ds.audit.facilityKeywordHits > 0, `Expected facility hits in ${key}`);
    assert.ok(ds.audit.topCitations.length > 0, `Expected citations in ${key}`);
    assert.ok(ds.gyms[0].aiReason.length > 20, `Expected aiReason in ${key}`);
  }
});
