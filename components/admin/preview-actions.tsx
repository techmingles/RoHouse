"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, ExternalLink, Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AdminApiError, adminFetch } from "@/lib/admin/client";
import type { AdminListingDto } from "@/lib/admin/listings";
import type { ListingStatus } from "@/lib/generated/prisma/enums";

/**
 * Preview-mode actions: jump back to the editor, open the live page, or
 * publish a draft/archived listing straight from the preview.
 */
export function PreviewActions({
  listingId,
  status,
  slug,
}: {
  listingId: string;
  status: ListingStatus;
  slug: string;
}) {
  const router = useRouter();
  const [publishing, setPublishing] = useState(false);
  const isPublished = status === "PUBLISHED";

  async function handlePublish() {
    if (publishing) return;
    setPublishing(true);
    try {
      await adminFetch<{ listing: AdminListingDto }>(
        `/api/admin/listings/${listingId}`,
        { method: "PATCH", body: { status: "PUBLISHED" } },
      );
      toast.success("Listing published!", {
        description: "It's live on the public site now.",
      });
      router.refresh();
    } catch (caught) {
      if (caught instanceof AdminApiError) {
        if (caught.status === 401) {
          toast.error("Your session has expired. Please sign in again.");
          router.replace(
            `/admin/login?next=${encodeURIComponent(
              `/admin/listings/${listingId}/preview`,
            )}`,
          );
          return;
        }
        const detail = caught.fields[0]?.message ?? caught.message;
        toast.error(
          caught.status === 422
            ? "This listing isn't ready to publish yet."
            : "Couldn't publish this listing.",
          { description: detail },
        );
        return;
      }
      toast.error("Couldn't publish this listing. Please try again.");
    } finally {
      setPublishing(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button asChild variant="outline" size="sm" className="h-9">
        <Link href={`/admin/listings/${listingId}/edit`}>
          <ArrowLeft className="size-4" aria-hidden />
          Back to editor
        </Link>
      </Button>
      {isPublished && slug ? (
        <Button asChild size="sm" className="h-9">
          <Link href={`/listings/${slug}`} target="_blank" rel="noreferrer">
            <ExternalLink className="size-4" aria-hidden />
            View live
          </Link>
        </Button>
      ) : (
        <Button
          type="button"
          size="sm"
          className="h-9"
          onClick={() => void handlePublish()}
          disabled={publishing}
        >
          {publishing ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : (
            <Send className="size-4" aria-hidden />
          )}
          {publishing ? "Publishing..." : "Publish listing"}
        </Button>
      )}
    </div>
  );
}
