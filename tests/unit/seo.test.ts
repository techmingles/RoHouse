import { describe, expect, it } from "vitest";
import { pageMetadata, SITE_OG_IMAGE, SITE_TWITTER_IMAGE } from "@/lib/seo";

describe("pageMetadata", () => {
  it("sets canonical, Open Graph and Twitter metadata with explicit images", () => {
    const metadata = pageMetadata({
      title: "How it works",
      description: "How booking works on RoHouse.",
      path: "/how-it-works",
    });

    expect(metadata.title).toBe("How it works");
    expect(metadata.description).toBe("How booking works on RoHouse.");
    expect(metadata.alternates).toEqual({ canonical: "/how-it-works" });
    expect(metadata.openGraph).toMatchObject({
      type: "website",
      url: "/how-it-works",
      siteName: "RoHouse",
      locale: "en_IN",
      title: "How it works · RoHouse",
      description: "How booking works on RoHouse.",
      images: [{ url: SITE_OG_IMAGE }],
    });
    expect(metadata.twitter).toMatchObject({
      card: "summary_large_image",
      title: "How it works · RoHouse",
      description: "How booking works on RoHouse.",
      images: [SITE_TWITTER_IMAGE],
    });
    expect(metadata.robots).toBeUndefined();
  });

  it("supports absolute titles, custom images, article type and noindex", () => {
    const metadata = pageMetadata({
      title: "RoHouse — Find your next stay.",
      description: "Verified stays across India.",
      path: "/",
      absoluteTitle: true,
      type: "article",
      images: ["/custom-og"],
      twitterImages: ["/custom-twitter"],
      noIndex: true,
    });

    expect(metadata.title).toEqual({ absolute: "RoHouse — Find your next stay." });
    expect(metadata.openGraph).toMatchObject({
      type: "article",
      url: "/",
      title: "RoHouse — Find your next stay.",
      images: [{ url: "/custom-og" }],
    });
    expect(metadata.twitter).toMatchObject({
      title: "RoHouse — Find your next stay.",
      images: ["/custom-twitter"],
    });
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });
});
