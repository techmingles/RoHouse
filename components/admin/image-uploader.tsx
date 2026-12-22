"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { toast } from "sonner";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  GripVertical,
  ImagePlus,
  Loader2,
  Star,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AdminApiError, adminFetch } from "@/lib/admin/client";
import type { AdminImageDto, AdminListingDto } from "@/lib/admin/listings";
import { MAX_IMAGES_PER_LISTING, MAX_IMAGE_SIZE_MB } from "@/lib/constants";
import { cn } from "@/lib/utils";

const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif"] as const;
const MAX_BYTES = MAX_IMAGE_SIZE_MB * 1024 * 1024;
const ACCEPT_ATTR = ACCEPTED_TYPES.join(",");

function fileError(file: File): string | null {
  if (!(ACCEPTED_TYPES as readonly string[]).includes(file.type)) {
    return `"${file.name}" is not a JPG, PNG, WebP or AVIF image.`;
  }
  if (file.size <= 0) return `"${file.name}" is empty.`;
  if (file.size > MAX_BYTES) {
    return `"${file.name}" is larger than ${MAX_IMAGE_SIZE_MB} MB.`;
  }
  return null;
}

type UploaderListingResponse = { listing: AdminListingDto };
type UploadResponse = { images: AdminImageDto[]; listing: AdminListingDto };

/**
 * Listing photo manager: drag-and-drop or pick files, reorder by dragging
 * (or the arrow buttons), pick the cover with the star, edit alt text on
 * hover/focus (saved on blur) and delete photos. All mutations go through the
 * admin API and update the wizard via `onListing`.
 */
export function ImageUploader({
  listingId,
  images,
  onListing,
}: {
  listingId: string;
  images: AdminImageDto[];
  onListing: (listing: AdminListingDto) => void;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragTargetId, setDragTargetId] = useState<string | null>(null);

  const busy = uploading || busyAction !== null;
  const remainingSlots = Math.max(0, MAX_IMAGES_PER_LISTING - images.length);

  function reportError(caught: unknown) {
    if (caught instanceof AdminApiError) {
      if (caught.status === 401) {
        toast.error("Your session has expired. Please sign in again.");
        router.replace(
          `/admin/login?next=${encodeURIComponent(
            window.location.pathname + window.location.search,
          )}`,
        );
        return;
      }
      const message = caught.fields[0]?.message ?? caught.message;
      setError(message);
      toast.error(
        caught.message,
        message !== caught.message ? { description: message } : undefined,
      );
      return;
    }
    setError("Something went wrong. Please try again.");
    toast.error("Something went wrong. Please try again.");
  }

  async function uploadFiles(fileList: File[]) {
    setError(null);
    if (fileList.length === 0) return;
    if (uploading) return;

    if (fileList.length > remainingSlots) {
      setError(
        remainingSlots === 0
          ? `A listing can have up to ${MAX_IMAGES_PER_LISTING} photos. Delete a photo before adding more.`
          : `A listing can have up to ${MAX_IMAGES_PER_LISTING} photos. You can add ${remainingSlots} more.`,
      );
      return;
    }
    for (const file of fileList) {
      const problem = fileError(file);
      if (problem) {
        setError(problem);
        return;
      }
    }

    const form = new FormData();
    for (const file of fileList) form.append("files", file);

    setUploading(true);
    try {
      const data = await adminFetch<UploadResponse>(
        `/api/admin/listings/${listingId}/images`,
        { method: "POST", body: form },
      );
      onListing(data.listing);
      toast.success(
        `${fileList.length} ${fileList.length === 1 ? "photo" : "photos"} uploaded.`,
      );
    } catch (caught) {
      reportError(caught);
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  function onInputChange(event: ChangeEvent<HTMLInputElement>) {
    const files = event.target.files ? Array.from(event.target.files) : [];
    void uploadFiles(files);
  }

  function onDropzoneDragOver(event: DragEvent<HTMLElement>) {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    setDragOver(true);
  }

  function onDropzoneDrop(event: DragEvent<HTMLElement>) {
    if (!event.dataTransfer.files || event.dataTransfer.files.length === 0) return;
    event.preventDefault();
    setDragOver(false);
    void uploadFiles(Array.from(event.dataTransfer.files));
  }

  async function reorderIds(
    order: string[],
    actionKey: string,
    successMessage: string | null,
  ) {
    if (busy) return;
    setError(null);
    setBusyAction(actionKey);
    try {
      const data = await adminFetch<UploaderListingResponse>(
        `/api/admin/listings/${listingId}/images/reorder`,
        { method: "PATCH", body: { order } },
      );
      onListing(data.listing);
      if (successMessage) toast.success(successMessage);
    } catch (caught) {
      reportError(caught);
    } finally {
      setBusyAction(null);
    }
  }

  function moveImage(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= images.length) return;
    const next = [...images];
    const [moved] = next.splice(index, 1);
    if (!moved) return;
    next.splice(target, 0, moved);
    void reorderIds(
      next.map((image) => image.id),
      "reorder",
      target === 0 ? "Cover photo updated." : "Photo order updated.",
    );
  }

  function makeCover(index: number) {
    if (index <= 0) return;
    const next = [...images];
    const [moved] = next.splice(index, 1);
    if (!moved) return;
    next.unshift(moved);
    void reorderIds(
      next.map((image) => image.id),
      "reorder",
      "Cover photo updated.",
    );
  }

  function startImageDrag(event: DragEvent<HTMLElement>, imageId: string) {
    if (busy) {
      event.preventDefault();
      return;
    }
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", imageId);
    setDraggedId(imageId);
  }

  function endImageDrag() {
    setDraggedId(null);
    setDragTargetId(null);
  }

  function onCardDragOver(event: DragEvent<HTMLElement>, targetId: string) {
    if (!draggedId || draggedId === targetId) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    if (dragTargetId !== targetId) setDragTargetId(targetId);
  }

  function onCardDrop(event: DragEvent<HTMLElement>, targetId: string) {
    event.preventDefault();
    const sourceId = draggedId || event.dataTransfer.getData("text/plain") || null;
    setDraggedId(null);
    setDragTargetId(null);
    if (!sourceId || sourceId === targetId) return;
    const fromIndex = images.findIndex((image) => image.id === sourceId);
    if (fromIndex < 0) return;
    const remaining = images.filter((image) => image.id !== sourceId);
    const targetIndex = remaining.findIndex((image) => image.id === targetId);
    if (targetIndex < 0) return;
    const dragged = images[fromIndex];
    if (!dragged) return;
    remaining.splice(targetIndex, 0, dragged);
    void reorderIds(
      remaining.map((image) => image.id),
      "reorder",
      targetIndex === 0 ? "Cover photo updated." : "Photo order updated.",
    );
  }

  async function saveAlt(image: AdminImageDto, rawValue: string) {
    const alt = rawValue.trim();
    if (alt === image.alt || busy) return;
    setError(null);
    setBusyAction(`alt:${image.id}`);
    try {
      const data = await adminFetch<UploaderListingResponse>(
        `/api/admin/listings/${listingId}/images/${image.id}`,
        { method: "PATCH", body: { alt } },
      );
      onListing(data.listing);
      toast.success("Alt text saved.");
    } catch (caught) {
      reportError(caught);
    } finally {
      setBusyAction(null);
    }
  }

  async function deleteImage(image: AdminImageDto) {
    if (busy) return;
    setError(null);
    setBusyAction(`delete:${image.id}`);
    try {
      const data = await adminFetch<UploaderListingResponse>(
        `/api/admin/listings/${listingId}/images/${image.id}`,
        { method: "DELETE" },
      );
      onListing(data.listing);
      toast.success("Photo deleted.");
    } catch (caught) {
      reportError(caught);
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {images.length} of {MAX_IMAGES_PER_LISTING} photos used. The first photo is
          the cover shown in search results.
        </p>
        {busy ? (
          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
            {uploading ? "Uploading..." : "Updating photos..."}
          </span>
        ) : null}
      </div>

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{error}</span>
        </div>
      ) : null}

      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT_ATTR}
        multiple
        tabIndex={-1}
        aria-hidden
        className="sr-only"
        onChange={onInputChange}
      />

      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        onDragEnter={onDropzoneDragOver}
        onDragOver={onDropzoneDragOver}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setDragOver(false);
          }
        }}
        onDrop={onDropzoneDrop}
        disabled={uploading || remainingSlots === 0}
        className={cn(
          "flex w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60",
          dragOver
            ? "border-primary bg-primary-soft/70"
            : "border-border bg-muted/30 hover:border-primary/50 hover:bg-muted/50",
        )}
      >
        <span className="flex size-11 items-center justify-center rounded-full bg-card text-primary shadow-sm">
          {uploading ? (
            <Loader2 className="size-5 animate-spin" aria-hidden />
          ) : (
            <UploadCloud className="size-5" aria-hidden />
          )}
        </span>
        <span className="text-sm font-medium text-foreground">
          {uploading
            ? "Uploading your photos..."
            : remainingSlots === 0
              ? "Photo limit reached"
              : "Drag photos here or click to upload"}
        </span>
        <span className="text-xs text-muted-foreground">
          JPG, PNG, WebP or AVIF · up to {MAX_IMAGE_SIZE_MB} MB each · {remainingSlots}{" "}
          slot{remainingSlots === 1 ? "" : "s"} left
        </span>
      </button>

      {images.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-border bg-card px-4 py-10 text-center">
          <span className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <ImagePlus className="size-5" aria-hidden />
          </span>
          <p className="mt-3 text-sm font-medium text-foreground">No photos yet</p>
          <p className="mt-1 max-w-xs text-xs text-muted-foreground">
            Upload at least 3 photos to publish. The first image you upload becomes the
            cover - drag or use the star to change it later.
          </p>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {images.map((image, index) => {
            const isDragged = draggedId === image.id;
            const isTarget = dragTargetId === image.id && draggedId !== image.id;
            const altBusy = busyAction === `alt:${image.id}`;
            const deleteBusy = busyAction === `delete:${image.id}`;
            return (
              <li
                key={image.id}
                onDragOver={(event) => onCardDragOver(event, image.id)}
                onDrop={(event) => onCardDrop(event, image.id)}
                className={cn(
                  "group overflow-hidden rounded-xl border bg-card shadow-sm transition-all",
                  isTarget ? "border-primary ring-2 ring-primary/30" : "border-border",
                  isDragged && "opacity-50",
                )}
              >
                <div
                  draggable={!busy}
                  onDragStart={(event) => startImageDrag(event, image.id)}
                  onDragEnd={endImageDrag}
                  className={cn(
                    "relative aspect-[4/3] w-full overflow-hidden bg-muted",
                    !busy && "cursor-grab active:cursor-grabbing",
                  )}
                >
                  <Image
                    src={image.url}
                    alt={image.alt || `Listing photo ${index + 1}`}
                    fill
                    sizes="(min-width: 1280px) 320px, (min-width: 640px) 45vw, 90vw"
                    className="pointer-events-none object-cover"
                    draggable={false}
                    unoptimized={image.url.startsWith("/uploads/")}
                  />

                  <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-card/95 px-2 py-0.5 text-[11px] font-semibold text-foreground shadow-sm">
                    {image.isCover ? (
                      <>
                        <Star
                          className="size-3 fill-primary text-primary"
                          aria-hidden
                        />
                        Cover
                      </>
                    ) : (
                      `#${index + 1}`
                    )}
                  </span>

                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 via-black/35 to-transparent p-2 pt-8 transition-opacity lg:opacity-0 lg:group-hover:opacity-100 lg:focus-within:opacity-100">
                    <label htmlFor={`alt-${image.id}`} className="sr-only">
                      Alt text for photo {index + 1}
                    </label>
                    <div className="relative">
                      <Input
                        id={`alt-${image.id}`}
                        type="text"
                        defaultValue={image.alt}
                        maxLength={200}
                        placeholder="Describe this photo (alt text)"
                        disabled={altBusy}
                        onBlur={(event) =>
                          void saveAlt(image, event.currentTarget.value)
                        }
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            event.currentTarget.blur();
                          }
                        }}
                        className="h-8 border-white/20 bg-card/95 text-xs text-foreground shadow-sm placeholder:text-muted-foreground"
                      />
                      {altBusy ? (
                        <Loader2
                          className="absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 animate-spin text-muted-foreground"
                          aria-hidden
                        />
                      ) : null}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-1 border-t border-border px-2 py-1.5">
                  <span
                    draggable={!busy}
                    onDragStart={(event) => startImageDrag(event, image.id)}
                    onDragEnd={endImageDrag}
                    className={cn(
                      "inline-flex size-7 items-center justify-center rounded-md text-muted-foreground",
                      !busy && "cursor-grab hover:bg-muted hover:text-foreground",
                    )}
                    title="Drag to reorder"
                  >
                    <GripVertical className="size-4" aria-hidden />
                    <span className="sr-only">Drag photo {index + 1} to reorder</span>
                  </span>

                  <div className="flex items-center gap-0.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      disabled={busy || index === 0}
                      onClick={() => moveImage(index, -1)}
                      aria-label={`Move photo ${index + 1} earlier`}
                      title="Move earlier"
                    >
                      <ArrowLeft className="size-4" aria-hidden />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      disabled={busy || index === images.length - 1}
                      onClick={() => moveImage(index, 1)}
                      aria-label={`Move photo ${index + 1} later`}
                      title="Move later"
                    >
                      <ArrowRight className="size-4" aria-hidden />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      disabled={busy || image.isCover}
                      onClick={() => makeCover(index)}
                      aria-label={
                        image.isCover
                          ? `Photo ${index + 1} is the cover`
                          : `Make photo ${index + 1} the cover`
                      }
                      title={image.isCover ? "Cover photo" : "Make cover"}
                      className={image.isCover ? "text-primary" : undefined}
                    >
                      <Star
                        className={cn("size-4", image.isCover && "fill-primary")}
                        aria-hidden
                      />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      disabled={busy}
                      onClick={() => void deleteImage(image)}
                      aria-label={`Delete photo ${index + 1}`}
                      title="Delete photo"
                      className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    >
                      {deleteBusy ? (
                        <Loader2 className="size-4 animate-spin" aria-hidden />
                      ) : (
                        <Trash2 className="size-4" aria-hidden />
                      )}
                    </Button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
