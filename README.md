# 3주 뒤 유령회원 (Ghost Gym)

**AI가 1위로 뽑은 헬스장, 등록하면 3주 뒤 유령회원.**

AI에게 "신촌/안암/관악/강남 헬스장 추천해 줘"라고 물으면 기구·시설·24시·가격 위주로 1위를 추천합니다. 하지만 실제 헬스장 출석률을 결정하는 핵심은 **집·학교·지하철역에서의 실제 도보 거리, 언덕 경사도(DEM), 귀가 동선 이탈 거리**입니다.

**3주 뒤 유령회원**은 GenRank.com 전국 69개 권역 AI 추천 데이터에 **실제 보행자 도보 경로(OSRM / 네이버 길찾기)**, **30m 해상도 지형 고도·경사도(Open-Meteo DEM)**, **네이버·카카오·OSM 전국 헬스장 검색**, **직접 입력 가능한 투명 회비 계산**을 결합해, 블렌더 3D 투명 유령이 실제 언덕길을 걸으며 Lv.1→Lv.5로 지쳐가는 과정과 **예상 이탈 주차·미출석 기부금(원)**을 등록 전에 검산해 주는 웹 서비스입니다.

> 출처: GenRank.com

---

## 주요 기능

- **4단계 직관 게이트 플로우 (스포일러 방지)**
  1. **STEP 1 · 내 집 설정**: 전국 주소·지하철역·대학명 검색(LLM/스마트 지오코더), GPS, 빠른 선택 5종 및 지도 핀 드래그로 출발지 확정
  2. **STEP 2 · 내 헬스장 선택**: GenRank AI 추천 지점 선택(생존율 스포일러 숨김) + **네이버 지역 검색 / 카카오 로컬 / OSM 기반 전국 헬스장 후보 검색·주변 탐색·지도 직접 찍기** + **투명한 회비 입력(통상 평균 시세 기준 vs 직접 입력 실제 회비 기준)** 및 네이버 플레이스 가격 확인 링크
  3. **STEP 3 · 지도 위 실시간 5단계 유령 언덕 체험**: Blender 5.3 Cycles(AgX)로 직접 제작한 5단계 3D 유령(`Lv.1 득근 생존자` ~ `Lv.5 명예 기부천사`)이 실제 도로 경로와 고도 단면 위를 걸으며 의지력 HP 감소 체험
  4. **STEP 4 · 최종 기부금 영수증 & AI 맹점 팩트체크**: 내 헬스장 vs GenRank AI 1위 비교, 예상 기부금 영수증, **네이버 도보 길찾기(`pathType=3`)** 바로가기, AI 답변 내 시설 언급 vs 언덕/경사 언급 횟수 감사
- **검색엔진 최적화(SSR/SSG)**: 대학가별(`/campus/[slug]`)·지점별(`/gym/[id]`) 고유 URL, 동적 메타 태그, `opengraph-image`, `robots.txt`, `sitemap.xml`

---

## 사용한 GenRank API v2 엔드포인트

모든 GenRank 및 외부 검색 API 호출은 Next.js 서버(백엔드)에서만 수행하며 API 키를 클라이언트에 노출하지 않습니다. 주간 발행(`week`) 기준으로 디스크/메모리 캐싱하여 호출 한도를 보호합니다.

- `GET /api/v2/runs?language=ko` — 최신 완료 측정 주간(`week`) 확인 및 주간 갱신 기준
- `GET /api/v2/regions?language=ko` — 전국 69개 피트니스 지원 권역 메타데이터 조회
- `GET /api/v2/questions/services-fitness-{gyms|pt|yoga}--{regionKey}/results?language=ko` — 권역별 AI 추천 지점 순위, 언급 빈도, AI 원문 답변 및 인용 출처 조회

### 결합한 외부 데이터 / API
- **TMAP 보행자 도보 경로 API (`apis.openapi.sk.com/tmap/routes/pedestrian`)** / **OSRM Foot Routing** / **NCP Directions 5** — 국내 골목·계단·횡단보도 포함 실제 보행자 경로·거리·소요시간
- **TMAP POI 통합 검색 API (`apis.openapi.sk.com/tmap/pois`)** / **네이버 지역 검색** / **카카오 로컬** / **OpenStreetMap Overpass·Nominatim** — 사용자가 직접 다니거나 고민 중인 전국 동네 헬스장 다중 후보 검색 및 주변 탐색
- **Open-Meteo Elevation API** (`api.open-meteo.com/v1/elevation`) — 경로 구간별 실제 해발고도(m) 및 최대 경사도(%)
- **NCP 네이버 지도 SDK (선택) + 다크 한글 OpenStreetMap (Leaflet)** — 인터랙티브 지도 및 실시간 3D 유령 마커

---

## 로컬 실행 방법

```bash
# 1. 의존성 설치
npm install

# 2. 환경변수 설정 (.env.example 참고)
cp .env.example .env.local
# .env.local에 GENRANK_API_KEY=grk_... 입력
# (선택) NAVER_SEARCH_CLIENT_ID / NAVER_SEARCH_CLIENT_SECRET / KAKAO_REST_API_KEY 입력

# 3. GenRank API v2 최신 주간 스냅샷 동기화 (권장)
npm run sync:genrank

# 4. 개발 서버 실행 (포트 3001)
npm run dev
```

브라우저에서 `http://127.0.0.1:3001` 접속.

```bash
# 프로덕션 빌드 검증
npm run build
npm run start
```
