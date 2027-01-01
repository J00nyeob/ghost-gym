import { NextResponse } from "next/server";
import { LatLng } from "@/lib/types";

interface ResolvePlaceBody {
  query?: string;
  near?: LatLng;
  regionLabel?: string;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as ResolvePlaceBody;
    const rawQuery = (body.query ?? "").trim();
    if (!rawQuery || rawQuery.length < 2) {
      return NextResponse.json(
        { error: "헬스장 이름이나 주소를 2글자 이상 입력해 주세요." },
        { status: 400 }
      );
    }

    const near = body.near;
    const regionHint = (body.regionLabel ?? "").replace(/\(.*\)/g, "").trim();

    // 1) Kakao Local API가 설정되어 있으면 가장 정확한 한국 상호명 검색 우선 사용
    const kakaoKey = process.env.KAKAO_REST_API_KEY?.trim();
    if (kakaoKey) {
      try {
        const params = new URLSearchParams({
          query: rawQuery,
          size: "5",
        });
        if (near) {
          params.set("x", String(near.lng));
          params.set("y", String(near.lat));
          params.set("radius", "8000");
        }
        const res = await fetch(
          `https://dapi.kakao.com/v2/local/search/keyword.json?${params.toString()}`,
          { headers: { Authorization: `KakaoAK ${kakaoKey}` } }
        );
        if (res.ok) {
          const json = await res.json();
          const doc = json?.documents?.[0];
          if (doc?.y && doc?.x) {
            return NextResponse.json({
              name: doc.place_name || rawQuery,
              address: doc.road_address_name || doc.address_name || regionHint,
              coord: {
                lat: Number(parseFloat(doc.y).toFixed(5)),
                lng: Number(parseFloat(doc.x).toFixed(5)),
              },
              source: "kakao",
            });
          }
        }
      } catch {
        // fallback to Nominatim
      }
    }

    // 2) OpenStreetMap Nominatim (출발지 인근 viewbox 우선 + 전국 확장)
    const searchCandidates = [
      regionHint ? `${regionHint} ${rawQuery}` : rawQuery,
      rawQuery,
    ];

    for (const q of searchCandidates) {
      try {
        const params = new URLSearchParams({
          format: "json",
          limit: "3",
          countrycodes: "kr",
          "accept-language": "ko",
          q,
        });
        if (near) {
          const d = 0.045; // 약 4~5km 반경 우선
          params.set(
            "viewbox",
            `${near.lng - d},${near.lat + d},${near.lng + d},${near.lat - d}`
          );
        }
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3200);
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?${params.toString()}`,
          {
            headers: { "User-Agent": "GhostGym-GenRankContest/1.0" },
            signal: controller.signal,
          }
        );
        clearTimeout(timer);
        if (!res.ok) continue;
        const arr = await res.json();
        if (Array.isArray(arr) && arr[0]?.lat && arr[0]?.lon) {
          return NextResponse.json({
            name: rawQuery,
            address: String(arr[0].display_name || regionHint)
              .split(",")
              .slice(0, 2)
              .join(" ")
              .trim(),
            coord: {
              lat: Number(parseFloat(arr[0].lat).toFixed(5)),
              lng: Number(parseFloat(arr[0].lon).toFixed(5)),
            },
            source: "osm",
          });
        }
      } catch {
        // continue
      }
    }

    return NextResponse.json(
      {
        error: `"${rawQuery}" 위치를 찾지 못했습니다. 지도를 직접 클릭해서 헬스장 위치를 찍어 보세요.`,
      },
      { status: 404 }
    );
  } catch (error) {
    console.error("[/api/resolve-place] error:", error);
    return NextResponse.json(
      { error: "헬스장 위치 검색 중 오류가 발생했습니다." },
      { status: 500 }
    );
  }
}
