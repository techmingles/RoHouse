/** Canonical site origin (no trailing slash). Used for metadata, sitemap and OG. */
export const APP_URL = (
  process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"
).replace(/\/+$/, "");

/** Build an absolute URL from a site-relative path (or pass through http(s) URLs). */
export function absoluteUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return `${APP_URL}${path.startsWith("/") ? path : `/${path}`}`;
}
