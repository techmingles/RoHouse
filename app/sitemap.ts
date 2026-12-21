import type { MetadataRoute } from "next";
import { getPublishedSlugs } from "@/lib/listing-detail";
import { absoluteUrl } from "@/lib/site";

/** /sitemap.xml — home, search, and every published listing. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const slugs = await getPublishedSlugs();

  return [
    {
      url: absoluteUrl("/"),
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: absoluteUrl("/search"),
      changeFrequency: "daily",
      priority: 0.7,
    },
    ...slugs.map(({ slug, updatedAt }) => ({
      url: absoluteUrl(`/listings/${slug}`),
      lastModified: updatedAt,
      changeFrequency: "daily" as const,
      priority: 0.8,
    })),
  ];
}
