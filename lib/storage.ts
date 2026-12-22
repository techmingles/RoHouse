import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { MAX_IMAGE_SIZE_MB } from "@/lib/constants";
import { readImageDimensions } from "@/lib/image-meta";

/**
 * Listing photo storage. Phase 5 ships the local driver (`public/uploads/`)
 * per `dev/02-architecture.md` / `dev/06-task-plan.md`; the S3 driver can be
 * slotted in behind the same `saveListingImage` / `deleteStoredImage` surface.
 */

export const ACCEPTED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
] as const;
export type AcceptedImageType = (typeof ACCEPTED_IMAGE_TYPES)[number];

const EXTENSION_BY_TYPE: Record<AcceptedImageType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
};

export const MAX_IMAGE_BYTES = MAX_IMAGE_SIZE_MB * 1024 * 1024;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MANAGED_UPLOAD_RE =
  /^\/uploads\/listings\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(?:jpg|png|webp|avif)$/i;

export type StorageDriver = "local" | "s3";

export function getStorageDriver(): StorageDriver {
  return process.env.STORAGE_DRIVER === "s3" ? "s3" : "local";
}

/** Returns an error message for an invalid upload, or null when acceptable. */
export function validateImageCandidate(candidate: {
  type: string;
  size: number;
}): string | null {
  if (!(candidate.type in EXTENSION_BY_TYPE)) {
    return "Only JPG, PNG, WebP or AVIF images are allowed.";
  }
  if (!Number.isFinite(candidate.size) || candidate.size <= 0) {
    return "The image file is empty.";
  }
  if (candidate.size > MAX_IMAGE_BYTES) {
    return `Images must be ${MAX_IMAGE_SIZE_MB} MB or smaller.`;
  }
  return null;
}

export type StoredImage = {
  url: string;
  width: number | null;
  height: number | null;
  bytes: number;
};

function uploadRoot(): string {
  return path.join(process.cwd(), "public", "uploads");
}

export function isManagedUploadUrl(url: string): boolean {
  return MANAGED_UPLOAD_RE.test(url);
}

const CONTENT_TYPE_BY_EXTENSION: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  avif: "image/avif",
};

export type StoredImageFile = {
  bytes: Buffer;
  contentType: string;
};

/**
 * Read a runtime-uploaded photo for serving over HTTP. `segments` are the URL
 * path segments after `/uploads/` (e.g. `["listings", listingId, fileName]`).
 * Only the managed `/uploads/listings/<uuid>/<uuid>.<ext>` namespace resolves;
 * everything else returns null.
 */
export async function readStoredImage(
  segments: readonly string[],
): Promise<StoredImageFile | null> {
  const relative = segments.join("/");
  if (!MANAGED_UPLOAD_RE.test(`/uploads/${relative}`)) return null;
  const root = uploadRoot();
  const target = path.join(root, relative);
  if (!target.startsWith(root + path.sep)) return null;
  const extension = relative.slice(relative.lastIndexOf(".") + 1).toLowerCase();
  const contentType = CONTENT_TYPE_BY_EXTENSION[extension];
  if (!contentType) return null;
  try {
    const bytes = await readFile(target);
    return { bytes, contentType };
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== "ENOENT") {
      console.warn("Could not read uploaded image", `/${relative}`, code ?? error);
    }
    return null;
  }
}

/** Persist an uploaded image and return its public URL + sniffed dimensions. */
export async function saveListingImage(
  listingId: string,
  file: { type: string; bytes: Buffer },
): Promise<StoredImage> {
  if (!UUID_RE.test(listingId)) throw new Error("Invalid listing id.");
  if (getStorageDriver() !== "local") {
    throw new Error("Only the local storage driver is available in this build.");
  }
  const extension = EXTENSION_BY_TYPE[file.type as AcceptedImageType];
  if (!extension) throw new Error("Unsupported image type.");

  const fileName = `${randomUUID()}.${extension}`;
  const directory = path.join(uploadRoot(), "listings", listingId);
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, fileName), file.bytes);

  const dimensions = readImageDimensions(file.bytes);
  return {
    url: `/uploads/listings/${listingId}/${fileName}`,
    width: dimensions?.width ?? null,
    height: dimensions?.height ?? null,
    bytes: file.bytes.byteLength,
  };
}

/** Best-effort delete of a managed upload; ignores legacy/remote URLs. */
export async function deleteStoredImage(url: string): Promise<void> {
  if (!isManagedUploadUrl(url)) return;
  const root = uploadRoot();
  const target = path.join(root, url.replace(/^\/uploads\//, ""));
  if (!target.startsWith(root + path.sep)) return;
  try {
    await unlink(target);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== "ENOENT") {
      console.warn("Could not delete uploaded image", url, code ?? error);
    }
  }
}
