import type { NextRequest } from "next/server";
import { readStoredImage } from "@/lib/storage";

/**
 * Serves listing photos uploaded at runtime through the local storage driver.
 *
 * Next.js only serves files that existed in `public/` when the app was built,
 * so files written to `public/uploads/listings/...` after build would 404 on
 * `next start` without this handler. The URL shape stays
 * `/uploads/listings/<listingId>/<fileName>` as stored in `listing_images.url`.
 *
 * Filenames are random UUIDs and a file's bytes never change, so successful
 * responses are cached immutably. Only the managed listing-upload namespace is
 * readable (`readStoredImage` rejects anything else, including traversal).
 */

type RouteContext = { params: Promise<{ path: string[] }> };

export async function GET(_request: NextRequest, { params }: RouteContext) {
  const { path: segments } = await params;
  const image = await readStoredImage(segments);
  if (!image) {
    return new Response("Not found", {
      status: 404,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }
  return new Response(new Uint8Array(image.bytes), {
    status: 200,
    headers: {
      "Content-Type": image.contentType,
      "Content-Length": String(image.bytes.byteLength),
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
