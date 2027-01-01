import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CAMPUS_PRESETS, getCampusBySlug } from "@/data/campuses";
import { GhostGymWorkbench } from "@/components/GhostGymWorkbench";
import {
  buildHomeBenchmarkReport,
  runInitialCampusSimulation,
} from "@/lib/server-simulation";

export const revalidate = 3600;

export function generateStaticParams() {
  return CAMPUS_PRESETS.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const campus = getCampusBySlug(slug);
  if (!campus) return {};

  const title = `${campus.name} AI 추천 헬스장 기부금 검산`;
  const description = `${campus.regionLabel}(${campus.subwayStation}) 기준 AI 추천 헬스장 실제 도보 거리·언덕 경사도·3주 뒤 유령회원 확률 검산. 출처: GenRank.com`;

  return {
    title,
    description,
    alternates: {
      canonical: `/campus/${campus.slug}`,
    },
    openGraph: {
      title,
      description,
      type: "article",
      url: `/campus/${campus.slug}`,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  };
}

export default async function CampusPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const campus = getCampusBySlug(slug);
  if (!campus) notFound();

  const { dataset, results } = await runInitialCampusSimulation(campus);
  const benchmarkReport = await buildHomeBenchmarkReport({
    campusSlug: campus.slug,
    dataset,
    results,
  });

  return (
    <GhostGymWorkbench
      initialCampus={campus}
      initialDataset={dataset}
      initialResults={results}
      benchmarkReport={benchmarkReport}
    />
  );
}
