"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import {
  Archive,
  Building2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  MoreHorizontal,
  Pencil,
  Send,
  Trash2,
} from "lucide-react";
import { StatusBadge } from "@/components/admin/status-badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AdminApiError, adminFetch } from "@/lib/admin/client";
import type { AdminListingDto, AdminListingRow } from "@/lib/admin/listings";
import { formatDateIST, formatINR } from "@/lib/utils";

const PROPERTY_TYPE_LABELS: Record<string, string> = {
  APARTMENT: "Apartment",
  STUDIO: "Studio",
  VILLA: "Villa",
  HOUSE: "House",
  ROOM: "Room",
  LOFT: "Loft",
};

function formatBathrooms(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

type RowAction = "publish" | "unpublish" | "duplicate" | "archive" | "delete";

type BusyState = { id: string; action: RowAction } | null;

/**
 * Admin listings table with per-row actions. Mutations hit the admin API and
 * call `router.refresh()` so the server-rendered rows (and counts) update.
 * Archive/delete ask for confirmation and explain the bookings-aware outcome.
 */
export function ListingsTable({ rows }: { rows: AdminListingRow[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<BusyState>(null);
  const [confirmRow, setConfirmRow] = useState<AdminListingRow | null>(null);

  async function handleApiError(error: unknown) {
    if (error instanceof AdminApiError) {
      if (error.status === 401) {
        toast.error("Your session has expired. Please sign in again.");
        router.replace(`/admin/login?next=${encodeURIComponent("/admin/listings")}`);
        return;
      }
      const description = error.fields
        .map((field) => field.message)
        .slice(0, 2)
        .join(" ");
      toast.error(error.message, description ? { description } : undefined);
      return;
    }
    toast.error("Something went wrong. Please try again.");
  }

  async function setStatus(row: AdminListingRow, status: "PUBLISHED" | "DRAFT") {
    const action: RowAction = status === "PUBLISHED" ? "publish" : "unpublish";
    setBusy({ id: row.id, action });
    try {
      await adminFetch<{ listing: AdminListingDto }>(`/api/admin/listings/${row.id}`, {
        method: "PATCH",
        body: { status },
      });
      toast.success(
        status === "PUBLISHED"
          ? `"${row.title}" is now live on the public site.`
          : `"${row.title}" moved back to draft.`,
      );
      router.refresh();
    } catch (error) {
      await handleApiError(error);
    } finally {
      setBusy(null);
    }
  }

  async function duplicateListing(row: AdminListingRow) {
    setBusy({ id: row.id, action: "duplicate" });
    try {
      const { listing } = await adminFetch<{ listing: AdminListingDto }>(
        `/api/admin/listings/${row.id}/duplicate`,
        { method: "POST" },
      );
      toast.success("Listing duplicated as a draft.", {
        description: `"${listing.title}" is ready to edit.`,
      });
      router.refresh();
    } catch (error) {
      await handleApiError(error);
    } finally {
      setBusy(null);
    }
  }

  async function confirmArchiveOrDelete() {
    const row = confirmRow;
    if (!row) return;
    const action: RowAction = row.bookingsCount > 0 ? "archive" : "delete";
    setBusy({ id: row.id, action });
    try {
      const result = await adminFetch<{ action: "archived" | "deleted" }>(
        `/api/admin/listings/${row.id}`,
        { method: "DELETE" },
      );
      setConfirmRow(null);
      toast.success(
        result.action === "archived"
          ? `"${row.title}" archived. Existing bookings are kept.`
          : `"${row.title}" deleted.`,
      );
      router.refresh();
    } catch (error) {
      await handleApiError(error);
    } finally {
      setBusy(null);
    }
  }

  const confirmingBusy =
    confirmRow !== null &&
    busy !== null &&
    busy.id === confirmRow.id &&
    (busy.action === "archive" || busy.action === "delete");
  const confirmHasBookings = (confirmRow?.bookingsCount ?? 0) > 0;

  return (
    <>
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Listing</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Price / night</TableHead>
            <TableHead>Capacity</TableHead>
            <TableHead className="text-center">Photos</TableHead>
            <TableHead>Updated</TableHead>
            <TableHead className="text-right">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => {
            const rowBusy = busy?.id === row.id ? busy.action : null;
            const place = [row.neighborhood, row.city].filter(Boolean).join(", ");
            return (
              <TableRow key={row.id}>
                <TableCell>
                  <div className="flex min-w-[240px] items-center gap-3">
                    <div className="relative size-14 shrink-0 overflow-hidden rounded-lg border border-border bg-muted">
                      {row.coverImageUrl ? (
                        <Image
                          src={row.coverImageUrl}
                          alt=""
                          fill
                          sizes="56px"
                          className="object-cover"
                          unoptimized={row.coverImageUrl.startsWith("/uploads/")}
                        />
                      ) : (
                        <span className="flex size-full items-center justify-center text-muted-foreground">
                          <Building2 className="size-5" aria-hidden />
                        </span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <Link
                        href={`/admin/listings/${row.id}/edit`}
                        className="line-clamp-1 max-w-[280px] font-medium text-foreground hover:text-primary hover:underline"
                        title={row.title}
                      >
                        {row.title}
                      </Link>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">
                        {PROPERTY_TYPE_LABELS[row.propertyType] ?? row.propertyType}
                        {place ? ` · ${place}` : ""}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-muted-foreground/80">
                        {row.bookingsCount > 0
                          ? `${row.bookingsCount} ${row.bookingsCount === 1 ? "booking" : "bookings"} · `
                          : ""}
                        /{row.slug}
                      </p>
                    </div>
                  </div>
                </TableCell>
                <TableCell>
                  <StatusBadge status={row.status} />
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  <span className="font-medium text-foreground">
                    {formatINR(row.basePricePaise)}
                  </span>
                  <span className="text-xs text-muted-foreground"> / night</span>
                </TableCell>
                <TableCell className="text-xs whitespace-nowrap text-muted-foreground">
                  <span className="block text-foreground">
                    {row.maxGuests} {row.maxGuests === 1 ? "guest" : "guests"}
                  </span>
                  {row.bedrooms} bd · {row.beds} {row.beds === 1 ? "bed" : "beds"} ·{" "}
                  {formatBathrooms(row.bathrooms)}{" "}
                  {row.bathrooms === 1 ? "bath" : "baths"}
                </TableCell>
                <TableCell className="text-center">
                  <span
                    className={
                      row.imagesCount === 0
                        ? "font-medium text-warning"
                        : "text-foreground"
                    }
                  >
                    {row.imagesCount}
                  </span>
                </TableCell>
                <TableCell className="text-xs whitespace-nowrap text-muted-foreground">
                  {formatDateIST(row.updatedAt)}
                </TableCell>
                <TableCell className="text-right">
                  {rowBusy && !confirmingBusy ? (
                    <span className="inline-flex size-8 items-center justify-center text-muted-foreground">
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                      <span className="sr-only">Working...</span>
                    </span>
                  ) : (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Actions for ${row.title}`}
                        >
                          <MoreHorizontal className="size-4" aria-hidden />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-48">
                        <DropdownMenuLabel>Manage</DropdownMenuLabel>
                        <DropdownMenuItem asChild>
                          <Link href={`/admin/listings/${row.id}/edit`}>
                            <Pencil className="size-4" aria-hidden />
                            Edit
                          </Link>
                        </DropdownMenuItem>
                        <DropdownMenuItem asChild>
                          <Link href={`/admin/listings/${row.id}/preview`}>
                            <Eye className="size-4" aria-hidden />
                            Preview
                          </Link>
                        </DropdownMenuItem>
                        {row.status === "PUBLISHED" ? (
                          <DropdownMenuItem asChild>
                            <Link
                              href={`/listings/${row.slug}`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              <ExternalLink className="size-4" aria-hidden />
                              View live
                            </Link>
                          </DropdownMenuItem>
                        ) : null}
                        <DropdownMenuSeparator />
                        {row.status === "PUBLISHED" ? (
                          <DropdownMenuItem
                            onSelect={() => void setStatus(row, "DRAFT")}
                          >
                            <EyeOff className="size-4" aria-hidden />
                            Unpublish
                          </DropdownMenuItem>
                        ) : (
                          <DropdownMenuItem
                            onSelect={() => void setStatus(row, "PUBLISHED")}
                          >
                            <Send className="size-4" aria-hidden />
                            Publish
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem onSelect={() => void duplicateListing(row)}>
                          <Copy className="size-4" aria-hidden />
                          Duplicate
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        {row.bookingsCount > 0 ? (
                          <DropdownMenuItem
                            variant="destructive"
                            onSelect={() => setConfirmRow(row)}
                          >
                            <Archive className="size-4" aria-hidden />
                            Archive
                          </DropdownMenuItem>
                        ) : (
                          <DropdownMenuItem
                            variant="destructive"
                            onSelect={() => setConfirmRow(row)}
                          >
                            <Trash2 className="size-4" aria-hidden />
                            Delete
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      <Dialog
        open={confirmRow !== null}
        onOpenChange={(open) => {
          if (!open && !confirmingBusy) setConfirmRow(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {confirmHasBookings ? "Archive this listing?" : "Delete this listing?"}
            </DialogTitle>
            <DialogDescription>
              {confirmRow ? (
                confirmHasBookings ? (
                  <>
                    <span className="font-medium text-foreground">
                      {confirmRow.title}
                    </span>{" "}
                    has {confirmRow.bookingsCount}{" "}
                    {confirmRow.bookingsCount === 1 ? "booking" : "bookings"}. It will
                    be archived and hidden from the public site, and existing bookings
                    are kept.
                  </>
                ) : (
                  <>
                    <span className="font-medium text-foreground">
                      {confirmRow.title}
                    </span>{" "}
                    has no bookings yet, so it will be permanently deleted along with
                    its photos, amenities and seasonal rates. This can&apos;t be undone.
                  </>
                )
              ) : null}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmRow(null)}
              disabled={confirmingBusy}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => void confirmArchiveOrDelete()}
              disabled={confirmingBusy}
            >
              {confirmingBusy ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                  Working...
                </>
              ) : confirmHasBookings ? (
                <>
                  <Archive className="size-4" aria-hidden />
                  Archive listing
                </>
              ) : (
                <>
                  <Trash2 className="size-4" aria-hidden />
                  Delete listing
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
