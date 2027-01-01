import type { MetadataRoute } from "next";
import { CAMPUS_PRESETS } from "@/data/campuses";
import { getRegionGymDataset } from "@/lib/genrank";
import { getSiteUrl } from "@/lib/site-url";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const SITE_URL = getSiteUrl();
  const entries: MetadataRoute.Sitemap = [
    {
      url: SITE_URL,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 1,
    },
  ];

  for (const c of CAMPUS_PRESETS) {
    entries.push({
      url: `${SITE_URL}/campus/${c.slug}`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.9,
    });
    const dataset = await getRegionGymDataset(c.regionKey);
    for (const gym of dataset.gyms) {
      entries.push({
        url: `${SITE_URL}/gym/${encodeURIComponent(gym.id)}`,
        lastModified: new Date(),
        changeFrequency: "weekly",
        priority: 0.7,
      });
    }
  }

  return entries;
}
