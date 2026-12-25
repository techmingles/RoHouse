import type { Metadata } from "next";
import { APP_NAME } from "@/lib/constants";

/** Root file-based social card routes (app/opengraph-image.tsx, app/twitter-image.tsx). */
export const SITE_OG_IMAGE = "/opengraph-image";
export const SITE_TWITTER_IMAGE = "/twitter-image";

export type PageMetadataInput = {
  title: string;
  description: string;
  /** Site-relative path used for canonical + og:url (e.g. "/how-it-works"). */
  path: string;
  /** Keep the title exactly as given instead of applying the "%s · RoHouse" template. */
  absoluteTitle?: boolean;
  type?: "website" | "article";
  images?: readonly string[];
  twitterImages?: readonly string[];
  noIndex?: boolean;
};

/**
 * Shared page metadata helper: canonical URL, Open Graph and Twitter card.
 *
 * A page-level `openGraph` / `twitter` object replaces the inherited one and
 * drops file-based images, so explicit image paths are always included here.
 * Listing detail pages keep relying on their colocated OG/Twitter image files
 * and therefore do not use this helper.
 */
export function pageMetadata({
  title,
  description,
  path,
  absoluteTitle = false,
  type = "website",
  images = [SITE_OG_IMAGE],
  twitterImages = [SITE_TWITTER_IMAGE],
  noIndex = false,
}: PageMetadataInput): Metadata {
  const socialTitle = absoluteTitle ? title : `${title} · ${APP_NAME}`;
  return {
    title: absoluteTitle ? { absolute: title } : title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type,
      url: path,
      siteName: APP_NAME,
      locale: "en_IN",
      title: socialTitle,
      description,
      images: images.map((url) => ({ url })),
    },
    twitter: {
      card: "summary_large_image",
      title: socialTitle,
      description,
      images: [...twitterImages],
    },
    ...(noIndex ? { robots: { index: false, follow: false } } : {}),
  };
}
