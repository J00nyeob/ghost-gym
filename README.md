# 3주 뒤 유령회원 (Ghost Gym)

**헬스장, 3주 만에 안 가는 이유 — 결국 집에서 가는 길입니다.**

AI에게 "신촌·안암·관악·강남 헬스장 추천해 줘"라고 물으면 6개 AI 모델은 기구·시설·24시·가격 위주로 1위를 뽑습니다. 실제 GenRank.com 응답 원문을 감사해 보면 **시설·가격 언급은 수십 회에 달하지만, 언덕 경사도나 귀가 동선 우회 언급은 0회**입니다.

**3주 뒤 유령회원**은 GenRank.com 전국 69개 피트니스 권역 AI 추천 데이터에 **TMAP 실제 보행자 도보 경로**, **Open-Meteo 30m 해상도 지형 고도·경사도(DEM)**, **전국 동네 헬스장 검색**, **투명 회비 계산**을 결합해, 직접 제작한 블렌더 3D 유령이 실제 언덕길을 걸으며 Lv.1→Lv.5로 지쳐가는 과정과 **예상 이탈 주차·미출석 기부금 영수증(치킨·아메리카노·국밥 환산 + PNG 저장 + 공유 링크)**을 등록 전에 검산해 주는 웹 서비스입니다.

> 출처: GenRank.com

---

## 주요 기능

- **풀블리드 3D 시네마틱 히어로 & 공감 훅**
  - Blender 5.3으로 직접 제작한 야간 언덕길 16:9 3D 유령 루프 영상과 "기구가 별로라서 헬스장 안 가는 사람은 없습니다" 훅 섹션
- **4단계 직관 게이트 플로우 (스포일러 방지)**
  1. **STEP 1 · 내 집 설정**: 전국 주소·지하철역·대학명 검색, GPS, 주요 대학가 빠른 선택 및 지도 핀 드래그로 출발지 확정
  2. **STEP 2 · 내 헬스장 선택**: GenRank AI 추천 지점 선택(생존율 스포일러 숨김) + **TMAP POI / 네이버·카카오·OSM 기반 전국 헬스장 검색·주변 탐색·지도 직접 찍기** + **투명한 회비 입력(통상 평균 시세 기준 vs 직접 입력 실제 회비 기준)** 및 네이버 플레이스 가격 확인 링크
  3. **STEP 3 · 지도 위 실시간 5단계 유령 언덕 체험**: Blender 5.3 Cycles(AgX)로 제작한 5단계 3D 유령(`Lv.1 득근 생존자` ~ `Lv.5 명예 기부천사`)이 실제 보행자 경로와 고도 단면 위를 0.7배속으로 걸으며 의지력 HP 감소와 상태 캡션을 실시간 체험
  4. **STEP 4 · 최종 기부금 영수증 & AI 맹점 팩트체크**:
     - 내 헬스장 vs GenRank AI 1위 생존율·절약액 비교
     - 공식 회전 스탬프(`명예 기부천사` / `유령회원 경보` / `갓생 생존 인증`) 및 **3D 실물 환산(치킨 N마리 · 아이스 아메리카노 N잔 · 뜨끈한 국밥 N그릇 / 생존 프로틴 인증)**
     - **1080×1350 공유용 영수증 PNG 저장** 및 친구에게 바로 STEP 4 결과를 보여 주는 **다이렉트 공유 URL(`?share=1&...`)**
     - **네이버 도보 길찾기(`pathType=3`)** 바로가기 및 AI 6개 모델 응답 원문 팩트체크(시설 언급 vs 언덕/경사 언급 0회) + GenRank.com 원천 순위 링크
- **검색엔진 최적화 (SSR / SSG)**
  - 대학가별(`/campus/[slug]`)·지점별(`/gym/[id]`) 고유 URL, 동적 메타 태그, `opengraph-image`, `robots.txt`, `sitemap.xml` 자동 프로덕션 도메인 연동

---

## 사용한 GenRank API v2 엔드포인트

모든 GenRank 및 외부 검색·경로 API 호출은 Next.js 서버(Route Handler / Server Component)에서만 수행하며, **API 키는 저장소와 클라이언트에 절대 노출하지 않습니다.** 주간 발행(`week`) 기준으로 스냅샷 캐시(`src/data/genrank-cache.json`)와 메모리 캐시를 우선 사용하여 API 호출 한도를 보호하고, 새 주간 측정이 나오면 갱신합니다.

- `GET /api/v2/runs?language=ko` — 최신 완료 측정 주간(`week`) 확인 및 주간 갱신 기준
- `GET /api/v2/regions?language=ko` — 전국 피트니스 지원 권역 메타데이터 조회
- `GET /api/v2/questions/services-fitness-{gyms|pt|yoga}--{regionKey}/results?language=ko` — 권역별 AI 추천 지점 순위, 모델별 언급 빈도, AI 원문 답변 및 인용 출처 조회

---

## 결합한 외부 데이터 / API 및 AI 도구 사용 범위

- **외부 데이터 / 공식 API (크롤링 미사용)**
  - **TMAP 보행자 도보 경로 API** (`apis.openapi.sk.com/tmap/routes/pedestrian`) / 폴백 OSRM Foot Routing — 골목·횡단보도 포함 실제 보행자 거리·경로·소요시간
  - **TMAP POI 통합 검색 API** (`apis.openapi.sk.com/tmap/pois`) / 폴백 OpenStreetMap Overpass·Nominatim — 전국 동네 헬스장 검색 및 주변 탐색
  - **Open-Meteo Elevation API** (`api.open-meteo.com/v1/elevation`) — 30m DEM 기반 경로 구간별 해발고도(m) 및 최대 경사도(%)
  - **OpenStreetMap / CartoDB Dark Matter (Leaflet)** & **네이버 도보 길찾기 딥링크** — 인터랙티브 지도 및 도보 확인 연계
- **AI 도구 및 제작 범위 고지**
  - **코드 작성 및 UI/UX 구현**: AI 코딩 어시스턴트를 활용해 Next.js 프론트엔드·백엔드 API Route를 설계·구현하고 직접 수정·검증했습니다.
  - **3D 캐릭터 및 히어로 루프 영상**: Blender 5.3 Python 스크립팅으로 5단계 투명 유령 캐릭터와 야간 언덕길 16:9 루프 영상을 직접 모델링·렌더링했습니다.
  - **보조 3D 미니 아이콘**: 홈 공감 카드 3종 및 영수증 실물 환산 4종(치킨·아메리카노·국밥·프로틴)의 보조 3D 아이콘을 생성형 이미지 도구로 제작해 다크 테마에 맞게 후처리했습니다.

---

## 로컬 실행 방법

```bash
# 1. 의존성 설치
npm install

# 2. 환경변수 설정 (.env.example 참고)
cp .env.example .env.local
# .env.local에 서버 전용 키 입력 (절대 Git에 커밋하지 않음)
# GENRANK_API_KEY=grk_...
# TMAP_APP_KEY=...

# 3. (선택) GenRank API v2 최신 주간 스냅샷 동기화
npm run sync:genrank

# 4. 개발 서버 실행 (포트 3001)
npm run dev
```

브라우저에서 `http://127.0.0.1:3001` 접속.

```bash
# 프로덕션 빌드 및 실행
npm run build
npm run start
```
