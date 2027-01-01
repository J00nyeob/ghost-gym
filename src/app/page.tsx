import { CAMPUS_PRESETS } from "@/data/campuses";
import { GhostGymWorkbench } from "@/components/GhostGymWorkbench";
import { runInitialCampusSimulation } from "@/lib/server-simulation";

export const revalidate = 3600;

export default async function HomePage() {
  const defaultCampus = CAMPUS_PRESETS[0];
  const { dataset, results } = await runInitialCampusSimulation(defaultCampus);

  return (
    <GhostGymWorkbench
      initialCampus={defaultCampus}
      initialDataset={dataset}
      initialResults={results}
    />
  );
}
