import type { NextRequest } from "next/server";
import { jsonOk } from "@/lib/api";
import { requireRole } from "@/lib/auth-guard";
import { invalidateListingsCache } from "@/lib/cache";
import { addListingImages, type UploadImageFile } from "@/lib/admin/listings";
import {
  actorFrom,
  internalError,
  invalidFields,
  listingNotFound,
} from "@/lib/admin/route-helpers";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * POST /api/admin/listings/:id/images - multipart upload (`files` or `file`
 * fields). Max 10 MB each, jpg/png/webp/avif (verified by magic bytes), and
 * at most MAX_IMAGES_PER_LISTING photos per listing. First image becomes cover.
 */
export async function POST(request: NextRequest, { params }: RouteContext) {
  const guard = await requireRole();
  if (!guard.ok) return guard.response;
  const { id } = await params;

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return invalidFields([
      { path: "files", message: "Upload images as multipart/form-data." },
    ]);
  }

  const entries = [...form.getAll("files"), ...form.getAll("file")];
  const files: UploadImageFile[] = [];
  for (const entry of entries) {
    if (typeof entry === "string") continue;
    files.push({
      name: entry.name,
      type: entry.type,
      bytes: Buffer.from(await entry.arrayBuffer()),
    });
  }

  try {
    const result = await addListingImages(id, files, actorFrom(guard.user, request));
    if (result.status === "not_found") return listingNotFound();
    if (result.status === "invalid") return invalidFields(result.fields);
    invalidateListingsCache();
    return jsonOk(
      { images: result.images, listing: result.listing },
      { status: 201, cache: "no-store" },
    );
  } catch (error) {
    return internalError("POST /api/admin/listings/:id/images", error);
  }
}
