import { ImageResponse } from "next/og";
import { APP_NAME } from "@/lib/constants";

export const OG_SIZE = { width: 1200, height: 630 };
export const OG_CONTENT_TYPE = "image/png";

export type OgSiteCard = {
  eyebrow?: string;
  title?: string;
  subtitle?: string;
};

/**
 * Branded 1200×630 Open Graph card for the home page and static info pages
 * (served at /opengraph-image and /twitter-image from the root segment).
 */
export function renderSiteOgImage(card: OgSiteCard = {}) {
  const eyebrow = card.eyebrow ?? "Verified stays across India";
  const title = card.title ?? "Find your next stay.";
  const subtitle =
    card.subtitle ??
    "Transparent INR pricing · Live availability · UPI-friendly checkout";
  const headlineSize = title.length > 60 ? 56 : title.length > 40 ? 64 : 74;

  return new ImageResponse(
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        width: "100%",
        height: "100%",
        padding: 64,
        background: "linear-gradient(135deg, #faf7f2 0%, #fbede8 55%, #f3eee7 100%)",
        color: "#1c1917",
        fontFamily: "sans-serif",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 52,
            height: 52,
            borderRadius: 14,
            background: "#c4553b",
            color: "#ffffff",
            fontSize: 30,
            fontWeight: 700,
          }}
        >
          R
        </div>
        <div
          style={{
            display: "flex",
            fontSize: 32,
            fontWeight: 600,
            letterSpacing: -0.5,
          }}
        >
          {APP_NAME}
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <div
          style={{
            display: "flex",
            fontSize: 24,
            fontWeight: 600,
            letterSpacing: 2,
            textTransform: "uppercase",
            color: "#c4553b",
          }}
        >
          {eyebrow}
        </div>
        <div
          style={{
            display: "flex",
            fontSize: headlineSize,
            fontWeight: 700,
            lineHeight: 1.08,
            letterSpacing: -1.5,
            maxWidth: 1040,
          }}
        >
          {title}
        </div>
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderTop: "2px solid #e7e1d8",
          paddingTop: 28,
        }}
      >
        <div style={{ display: "flex", fontSize: 28, fontWeight: 600 }}>{subtitle}</div>
        <div style={{ display: "flex", fontSize: 24, color: "#6b6560" }}>
          rohouse.in
        </div>
      </div>
    </div>,
    { ...OG_SIZE },
  );
}

export type OgListingCard = {
  title: string;
  location: string;
  priceLabel: string;
  rating: number | null;
  reviewCount: number;
};

/**
 * Branded 1200×630 Open Graph card for listing detail pages.
 * Text-only (no remote image fetch) so it renders deterministically at build
 * and at request time.
 */
export function renderListingOgImage(card: OgListingCard | null) {
  const title = card?.title ?? "Find your next stay.";
  const location = card?.location || "Verified stays across India";
  const priceLabel = card?.priceLabel ?? "Transparent ₹ pricing";
  const rating =
    card && card.rating !== null && card.reviewCount > 0
      ? `Rated ${card.rating.toFixed(1)} / 5 (${card.reviewCount} reviews)`
      : null;
  const headlineSize = title.length > 78 ? 52 : title.length > 52 ? 60 : 68;

  return new ImageResponse(
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        width: "100%",
        height: "100%",
        padding: 64,
        background: "linear-gradient(135deg, #faf7f2 0%, #fbede8 55%, #f3eee7 100%)",
        color: "#1c1917",
        fontFamily: "sans-serif",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 52,
            height: 52,
            borderRadius: 14,
            background: "#c4553b",
            color: "#ffffff",
            fontSize: 30,
            fontWeight: 700,
          }}
        >
          R
        </div>
        <div
          style={{
            display: "flex",
            fontSize: 32,
            fontWeight: 600,
            letterSpacing: -0.5,
          }}
        >
          {APP_NAME}
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <div
          style={{
            display: "flex",
            fontSize: 24,
            fontWeight: 600,
            letterSpacing: 2,
            textTransform: "uppercase",
            color: "#c4553b",
          }}
        >
          {location}
        </div>
        <div
          style={{
            display: "flex",
            fontSize: headlineSize,
            fontWeight: 700,
            lineHeight: 1.08,
            letterSpacing: -1.5,
            maxWidth: 1040,
          }}
        >
          {title}
        </div>
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderTop: "2px solid #e7e1d8",
          paddingTop: 28,
        }}
      >
        <div style={{ display: "flex", fontSize: 30, fontWeight: 600 }}>
          {priceLabel}
        </div>
        {rating ? (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              fontSize: 26,
              fontWeight: 500,
              color: "#6b6560",
            }}
          >
            {rating}
          </div>
        ) : (
          <div style={{ display: "flex", fontSize: 24, color: "#6b6560" }}>
            Book direct on rohouse.in
          </div>
        )}
      </div>
    </div>,
    { ...OG_SIZE },
  );
}
