import { OG_CONTENT_TYPE, OG_SIZE, renderSiteOgImage } from "@/lib/og-image";

export const alt = "RoHouse — verified stays across India";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
  return renderSiteOgImage();
}
