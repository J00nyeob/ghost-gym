import { CAMPUS_PRESETS } from "@/data/campuses";
import { GhostGymWorkbench } from "@/components/GhostGymWorkbench";
import {
  buildHomeBenchmarkReport,
  runInitialCampusSimulation,
} from "@/lib/server-simulation";

export const revalidate = 3600;

export default async function HomePage() {
  const defaultCampus = CAMPUS_PRESETS[0];
  const { dataset, results } = await runInitialCampusSimulation(defaultCampus);
  const benchmarkReport = await buildHomeBenchmarkReport({
    campusSlug: defaultCampus.slug,
    dataset,
    results,
  });

  return (
    <GhostGymWorkbench
      initialCampus={defaultCampus}
      initialDataset={dataset}
      initialResults={results}
      benchmarkReport={benchmarkReport}
    />
  );
}
