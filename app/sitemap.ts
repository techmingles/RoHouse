import type { MetadataRoute } from "next";
import { getPublishedSlugs } from "@/lib/listing-detail";
import { absoluteUrl } from "@/lib/site";

const INFO_PAGES: Array<{
  path: string;
  changeFrequency: "monthly" | "yearly";
  priority: number;
}> = [
  { path: "/how-it-works", changeFrequency: "monthly", priority: 0.6 },
  { path: "/about", changeFrequency: "monthly", priority: 0.5 },
  { path: "/help", changeFrequency: "monthly", priority: 0.6 },
  { path: "/cancellation-policies", changeFrequency: "monthly", priority: 0.5 },
  { path: "/privacy", changeFrequency: "yearly", priority: 0.3 },
  { path: "/terms", changeFrequency: "yearly", priority: 0.3 },
];

/** /sitemap.xml — home, search, info pages and every published listing. */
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
    ...INFO_PAGES.map((page) => ({
      url: absoluteUrl(page.path),
      changeFrequency: page.changeFrequency,
      priority: page.priority,
    })),
    ...slugs.map(({ slug, updatedAt }) => ({
      url: absoluteUrl(`/listings/${slug}`),
      lastModified: updatedAt,
      changeFrequency: "daily" as const,
      priority: 0.8,
    })),
  ];
}
