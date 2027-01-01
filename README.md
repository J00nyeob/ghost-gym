# 3주 뒤 유령회원 (Ghost Gym)

**헬스장, 3주 만에 안 가는 이유 — 결국 집에서 가는 길입니다.**

> **타겟 사용자 & 사용 시점**: 새 학기·월급날 자취방·집 근처 헬스장 **6개월 장기 결제 버튼을 누르기 10초 전**, 카운터 앞에서 "진짜 끝까지 다닐 수 있을까?"를 확인하려는 **대학생·직장인**

AI에게 "신촌·관악·동작·마포·강남 헬스장 추천해 줘"라고 물으면 6개 AI 모델은 기구·시설·24시·가격 위주로 1위를 뽑습니다. GenRank.com API v2의 서울 5대 생활권 실제 AI 응답 원문을 전수 분석하면 **시설·가격 언급은 471회인 반면, 언덕 경사도나 귀가 동선 우회 언급은 0회**입니다.

**3주 뒤 유령회원**은 GenRank.com 전국 69개 피트니스 권역 AI 추천 데이터에 **TMAP 실제 보행자 도보 경로**, **Open-Meteo 30m 해상도 지형 고도·경사도(DEM)**, **전국 동네 헬스장 검색**, **2인 공평 헬스 메이트 매칭**, **후보 보관함·주간 변동 추적·3주차 캘린더(.ics) 알림**을 결합해 등록 전에 유령회원 확률과 6개월 예상 기부금을 미리 검산해 주는 웹 서비스입니다.

- **라이브 서비스**: https://ghost-gym-ashy.vercel.app
- **출처**: [GenRank.com](https://www.genrank.com/ko-kr/c/services-fitness-gyms)

---

## 실제 구동 화면 (데스크톱 1440px · 모바일 390px)

> 모든 스크린샷은 실제 프로덕션 빌드(`next start`)에서 데스크톱(`1440×900`)과 모바일(`390×844`) 뷰포트로 촬영했으며, 가로 넘침(`scrollWidth > innerWidth`) 0건, 콘솔·런타임 오류 0건을 검증했습니다.

### 1. 데스크톱 화면 (`1440×900`)

| 풀블리드 3D 유령 히어로 & 타겟 훅 | 첫 화면 SSR 5대 생활권 실측 보드 · 원문 근거 · 개별 GenRank 링크 |
| :---: | :---: |
| ![Desktop Hero](docs/screenshots/desktop-hero.png) | ![Desktop Evidence Board](docs/screenshots/desktop-evidence-board.png) |

| 헬스 메이트 · 2인 공평 헬스장 매칭 (`/api/mate-match`) | STEP 4 기부금 영수증 · A vs B 대안 헬스장 나란히 비교 |
| :---: | :---: |
| ![Desktop Health Mate](docs/screenshots/desktop-health-mate.png) | ![Desktop A vs B Compare](docs/screenshots/desktop-step4-compare.png) |

### 2. 모바일 화면 (`390×844` — 가로 넘침 0px 검증)

| 모바일 히어로 (16:9 3D 씬 무가림 분리) | 모바일 5대 생활권 실측 보드 | 모바일 2인 공평 매칭 | 모바일 기부금 영수증 | 모바일 A vs B 대안 비교 |
| :---: | :---: | :---: | :---: | :---: |
| ![Mobile Hero](docs/screenshots/mobile-hero.png) | ![Mobile Evidence Board](docs/screenshots/mobile-evidence-board.png) | ![Mobile Health Mate](docs/screenshots/mobile-health-mate.png) | ![Mobile Step4 Receipt](docs/screenshots/mobile-step4-receipt.png) | ![Mobile Compare](docs/screenshots/mobile-compare-watchlist.png) |

---

## 핵심 기능

### 1. 첫 화면(`/`) SSR 5대 생활권 실측 리포트 · 원문 근거 · 개별 GenRank 링크
- 검색을 누르기 전에도 첫 화면 SSR HTML에서 **서울 5대 생활권(신촌·관악·동작·마포·강남)**의 AI 1위 헬스장 vs 같은 동네 비교 대안의 실제 도보 거리·언덕 경사·미출석 확률·6개월 예상 기부금을 즉시 확인할 수 있습니다.
- **AI 6개 모델 원문 답변 발췌 & 클릭 가능한 실제 인용 출처 링크**(지도 디렉토리·블로그 후기 등)를 화면에 그대로 공개해 "시설 언급 471회 vs 언덕·경사 언급 0회"의 근거를 투명하게 검증합니다.
- **모든 데이터 카드·행에 개별 GenRank.com 원천 링크**를 연결했습니다:
  - 카테고리 전체: `https://www.genrank.com/ko-kr/c/{categoryKey}`
  - 권역·질문 순위: `https://www.genrank.com/ko-kr/c/{categoryKey}/r/{regionKey}`
  - 개별 지점 엔티티: `https://www.genrank.com/ko-kr/e/{slug}`

### 2. 4단계 직관 게이트 플로우 (내 집 → 내 헬스장 → 3D 언덕 체험 → 영수증)
1. **STEP 1 · 내 집 설정**: 전국 주소·지하철역·대학명 검색, GPS, 주요 생활권 빠른 선택 및 지도 핀 드래그
2. **STEP 2 · 내 헬스장 선택**: GenRank AI 추천 지점 선택 + TMAP POI / 네이버·카카오·OSM 전국 헬스장 검색·주변 탐색·지도 직접 찍기 + 투명한 회비 입력(전국 평균 시세 vs 직접 입력 실제 회비)
3. **STEP 3 · 실시간 5단계 3D 유령 언덕 체험**: Blender 5.3 Cycles(AgX)로 제작한 5단계 3D 유령(`Lv.1 득근 생존자` ~ `Lv.5 명예 기부천사`)이 실제 보행자 경로와 30m 고도 단면 위를 걸으며 의지력 HP 감소 체험
4. **STEP 4 · 최종 기부금 영수증 & AI 맹점 팩트체크**: 3D 실물 환산(치킨·아메리카노·국밥·프로틴), `1080×1350` 공유용 PNG 영수증 저장, 다이렉트 공유 링크(`?share=1`), 네이버 도보 길찾기(`pathType=3`)

### 3. 결과 확인 후 화면 안에서 바로 이어지는 후속 액션
- **A vs B 대안 헬스장 나란히 비교 (`GymComparePanel`)**: 현재 선택한 헬스장과 같은 동네 대안 헬스장의 생존율·6개월 기부금 차이(치킨 환산)·도보·경사도를 나란히 비교하고 원클릭으로 영수증을 전환하거나 보관함에 저장합니다.
- **헬스 메이트 · 2인 공평 헬스장 매칭 (`POST /api/mate-match`, `HealthMatePanel`)**: "친구랑 같이 다니자" 했다가 한 명만 유령회원이 되는 문제를 해결합니다. 나와 친구 두 사람의 집 좌표를 넣으면 권역 AI 추천 후보 중 **두 사람 모두 살아남는 가장 공평한 헬스장**을 계산하고, `?mate=1&...` 친구 초대 링크로 바로 공유할 수 있습니다.

### 4. 다시 찾아올 이유: 후보 보관함 · 주간 GenRank 변동 추적 · 3주차 캘린더(.ics) 알림
- **내 후보 헬스장 보관함 (`localStorage` 최대 6곳)**: 헤더 `보관함 (N)` 버튼과 첫 화면/결과 화면에서 언제든 저장·재검산할 수 있으며, `GET /api/genrank-status`와 비교해 새 측정 주가 발표되면 업데이트 배지를 표시합니다.
- **3주차 유령 탈출 캘린더 알림 (`.ics` 다운로드)**: RFC-5545 표준 캘린더 파일을 생성해 등록 **1주차(Day 7)** 습관 체크와 **3주차(Day 21)** 작심삼주 경보를 Apple/Google 캘린더에 바로 등록할 수 있습니다.

### 5. 오류·응답 지연·빈 결과 UI 및 SEO / 페이지별 동적 OG
- **접근성 상태 안내 (`ApiStateNotice`)**: 모든 API 호출에 2.5초 응답 지연 안내(`slow`), 빈 결과 복구 안내(`empty`), 오류 시 원클릭 `다시 시도`(`error`, `role="alert"`)를 제공합니다.
- **페이지별 맞춤 메타 & 동적 Open Graph 이미지**:
  - 홈: `/opengraph-image`
  - 권역별: `/campus/[slug]` + `/campus/[slug]/opengraph-image`
  - 지점별: `/gym/[id]` + `/gym/[id]/opengraph-image`
  - `robots.txt` + `sitemap.xml` 자동 프로덕션 도메인 연동

---

## 사용한 GenRank API v2 엔드포인트 및 주간 자동 갱신

모든 GenRank 및 외부 검색·경로 API 호출은 Next.js 서버(Route Handler / Server Component)에서만 수행하며, **API 키는 저장소와 클라이언트에 절대 노출하지 않습니다.**

- `GET /api/v2/runs?language=ko` — 최신 완료 측정 주(`week_start`) 자동 감지 (`checkLatestGenRankStatus`)
- `GET /api/v2/regions?language=ko` — 전국 피트니스 지원 권역 메타데이터 조회
- `GET /api/v2/questions/services-fitness-{gyms|pt|yoga}--{regionKey}/results?language=ko` — 권역별 AI 추천 지점 순위, 4주 모델별 언급 빈도, AI 원문 답변 및 인용 출처 조회

### 주간 자동 갱신 일정 및 캐시 정책
- **Vercel Cron (`vercel.json`)**: 매주 월요일 `03:00 UTC (12:00 KST)`에 `GET /api/cron/sync-genrank`를 자동 실행해 `/api/v2/runs?language=ko`로 새 측정 주를 감지하고 메모리 캐시를 비운 뒤 서울 핵심 5대 생활권 데이터를 예열합니다.
- **실시간 주간 감지 API (`GET /api/genrank-status`)**: 클라이언트 보관함이 최신 측정 주와 저장 당시 측정 주를 비교해 주간 순위 변동을 안내합니다.
- **다계층 캐시**: 디스크 스냅샷(`src/data/genrank-cache.json`) + 서버 메모리 캐시 + Next.js ISR(`revalidate = 3600`)을 조합해 API 호출 한도를 안전하게 보호합니다.

---

## 결합한 외부 데이터 / API 및 AI 도구 사용 범위

- **외부 데이터 / 공식 API (크롤링 미사용)**
  - **TMAP 보행자 도보 경로 API** (`apis.openapi.sk.com/tmap/routes/pedestrian`) / 폴백 OSRM Foot Routing — 골목·횡단보도 포함 실제 보행자 거리·경로·소요시간
  - **TMAP POI 통합 검색 API** (`apis.openapi.sk.com/tmap/pois`) / 폴백 OpenStreetMap Overpass·Nominatim — 전국 동네 헬스장 검색 및 주변 탐색
  - **Open-Meteo Elevation API** (`api.open-meteo.com/v1/elevation`) — 30m DEM 기반 경로 구간별 해발고도(m) 및 최대 경사도(%)
  - **OpenStreetMap / CartoDB Dark Matter (Leaflet)** & **네이버 도보 길찾기 딥링크(`pathType=3`)**
- **AI 도구 및 제작 범위 고지**
  - **코드 작성 및 UI/UX 구현**: AI 코딩 어시스턴트와 협업해 Next.js 프론트엔드·백엔드 API Route·테스트를 설계·구현하고 직접 수정·검증했습니다.
  - **3D 캐릭터 및 히어로 루프 영상**: Blender 5.3 Python 스크립팅으로 5단계 투명 유령 캐릭터와 야간 언덕길 16:9 루프 영상을 직접 모델링·렌더링했습니다.
  - **보조 3D 미니 아이콘**: 홈 공감 카드 3종 및 영수증 실물 환산 4종(치킨·아메리카노·국밥·프로틴)의 보조 아이콘을 생성형 이미지 도구로 제작해 다크 테마에 맞게 후처리했습니다.

---

## 로컬 실행 및 테스트 방법

```bash
# 1. 의존성 설치
npm install

# 2. 환경변수 설정 (.env.example 참고)
cp .env.example .env.local
# .env.local에 서버 전용 키 입력 (절대 Git에 커밋하지 않음)
# GENRANK_API_KEY=grk_...
# TMAP_APP_KEY=...

# 3. 단위 테스트 실행 (GenRank 링크, .ics 캘린더, 유령 확률 계산, 캐시 무결성)
npm test

# 4. (선택) GenRank API v2 최신 주간 스냅샷 동기화
npm run sync:genrank

# 5. 개발 서버 실행 (포트 3001)
npm run dev
```

브라우저에서 `http://127.0.0.1:3001` 접속.

```bash
# 프로덕션 빌드 및 실행
npm run build
npm run start
```
