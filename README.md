# 3주 뒤 유령회원 (Ghost Gym)

**AI가 뽑은 우리 동네 1위 헬스장, 집·학교·지하철 동선에서 등록하면 얼마 기부할까?**

AI에게 "신촌/관악/강남 헬스장 추천해 줘"라고 물으면 기구·시설·리뷰로 1위를 추천합니다. 하지만 실제 헬스장 출석률을 결정하는 핵심은 **집·학교·지하철 출구에서의 실제 도보 거리, 언덕 경사도, 하교·퇴근 동선 이탈 거리**입니다.

**3주 뒤 유령회원**은 GenRank.com의 지역별 AI 추천 헬스장 지점 목록에 **실제 보행자 도보 경로(OSRM)**, **실제 지형 고도·경사도(Open-Meteo Elevation)**, **대학가·지하철역 동선**을 결합해, 내 헬린이 캐릭터가 언덕길을 걸어가며 의지력 HP가 깎이는 과정과 **예상 이탈 주차·연간 기부금(원)**을 미리 검산해 주는 웹 서비스입니다.

> 출처: GenRank.com

---

## 주요 기능

- **내 집·학교·지하철역 동선 기준 실시간 검산**: 지도 클릭, 출발 핀 드래그, GPS 현재 위치 또는 전국 10개 대학가 프리셋으로 출발지를 즉시 지정
- **실제 지형 고도 단면 & 캐릭터 시뮬레이션**: Open-Meteo 지형 고도(DEM) 단면 위를 헬린이 캐릭터가 걸어가며 언덕·거리에 따라 의지력 HP가 소모되고 '3주 뒤 유령회원'으로 변신
- **AI 1위 vs 내 동선 생존 1위 반전 비교**: AI 추천 순위와 실제 출석 생존율의 괴리, 예상 기부금 및 절약 가능 금액 제시
- **등록 전 즉시 액션**: 네이버 지도 길찾기, 카카오맵 후기, 진단서 텍스트 복사, 지점별 상세 리포트(`/gym/[id]`), GenRank 원천 페이지 링크 연결
- **검색엔진 최적화(SSR)**: 대학가별(`/campus/[slug]`)·지점별(`/gym/[id]`) 고유 URL, 동적 메타 태그, `opengraph-image`, `robots.txt`, `sitemap.xml`

---

## 사용한 GenRank API v2 엔드포인트

모든 GenRank API 호출은 Next.js 서버(백엔드)에서만 수행하며 API 키를 클라이언트에 노출하지 않습니다. 주간 발행(`week`) 기준으로 디스크/메모리 캐싱하여 호출 한도를 보호합니다.

- `GET /api/v2/runs?language=ko` — 최신 완료 측정 주간(`week`) 확인 및 주간 갱신 기준
- `GET /api/v2/questions/services-fitness-gyms--{regionKey}/results?language=ko` — 권역별 AI 추천 헬스장 지점 순위, 점수 및 AI 원문 답변 조회

### 결합한 외부 데이터 / API
- **OSRM Foot Routing** (`routing.openstreetmap.de`) — 실제 보행자 도보 경로·거리·소요시간
- **Open-Meteo Elevation API** (`api.open-meteo.com/v1/elevation`) — 경로 구간별 실제 해발고도(m) 및 최대 경사도(%)
- **OpenStreetMap Nominatim / Kakao Local API (선택)** — 개별 헬스장 지점 좌표 지오코딩
- **Leaflet + CartoDB Positron** — 인터랙티브 지도 시각화

---

## 로컬 실행 방법

```bash
# 1. 의존성 설치
npm install

# 2. 환경변수 설정 (.env.example 참고)
cp .env.example .env.local
# .env.local 파일에 GENRANK_API_KEY=grk_... 입력

# 3. GenRank API v2 최신 주간 스냅샷 동기화 (권장)
npm run sync:genrank

# 4. 개발 서버 실행
npm run dev
```

브라우저에서 `http://localhost:3000` 접속.

```bash
# 프로덕션 빌드 검증
npm run build
npm run start
```
