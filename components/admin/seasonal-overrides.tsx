"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AlertCircle, CalendarRange, Loader2, Plus, Trash2 } from "lucide-react";
import { Field, NumberField } from "@/components/admin/form-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AdminApiError, adminFetch, fieldErrorsToMap } from "@/lib/admin/client";
import type { AdminListingDto, AdminOverrideDto } from "@/lib/admin/listings";
import { priceOverrideSchema, zodFieldErrors } from "@/lib/validation/admin";
import { formatDateIST, formatINR } from "@/lib/utils";

type OverrideResponse = {
  override?: AdminOverrideDto;
  listing: AdminListingDto;
};

/**
 * Seasonal nightly price overrides for a listing. Add a date range + rate and
 * remove existing ones; the server rejects ranges that overlap.
 */
export function SeasonalOverrides({
  listingId,
  overrides,
  onListing,
}: {
  listingId: string;
  overrides: AdminOverrideDto[];
  onListing: (listing: AdminListingDto) => void;
}) {
  const router = useRouter();
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [price, setPrice] = useState(0);
  const [minNights, setMinNights] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  function handleApiError(caught: unknown) {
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
      if (caught.fields.length > 0) setErrors(fieldErrorsToMap(caught.fields));
      setFormError(caught.fields[0]?.message ?? caught.message);
      toast.error(caught.message, {
        description: caught.fields[0]?.message,
      });
      return;
    }
    setFormError("Something went wrong. Please try again.");
    toast.error("Something went wrong. Please try again.");
  }

  async function handleAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setFormError(null);

    const parsed = priceOverrideSchema.safeParse({
      startDate,
      endDate,
      nightlyPricePaise: Math.round(price * 100),
      minNights: minNights > 0 ? Math.round(minNights) : null,
    });
    if (!parsed.success) {
      setErrors(zodFieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setPending(true);
    try {
      const data = await adminFetch<OverrideResponse>(
        `/api/admin/listings/${listingId}/overrides`,
        { method: "POST", body: parsed.data },
      );
      onListing(data.listing);
      setStartDate("");
      setEndDate("");
      setPrice(0);
      setMinNights(0);
      setErrors({});
      toast.success("Seasonal rate added.");
    } catch (caught) {
      handleApiError(caught);
    } finally {
      setPending(false);
    }
  }

  async function handleDelete(override: AdminOverrideDto) {
    if (deletingId) return;
    setErrors({});
    setFormError(null);
    setDeletingId(override.id);
    try {
      const data = await adminFetch<OverrideResponse>(
        `/api/admin/listings/${listingId}/overrides/${override.id}`,
        { method: "DELETE" },
      );
      onListing(data.listing);
      toast.success("Seasonal rate removed.");
    } catch (caught) {
      handleApiError(caught);
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-foreground">Seasonal rates</h3>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          Override the nightly base price for festivals, peak weekends or long holidays.
          Ranges cannot overlap. Use the same check-in and check-out date for a single
          night.
        </p>
      </div>

      <form
        onSubmit={handleAdd}
        noValidate
        className="rounded-xl border border-border bg-muted/30 p-4"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-start">
          <Field
            id="override-start"
            label="Start date"
            error={errors.startDate}
            required
          >
            <Input
              id="override-start"
              type="date"
              value={startDate}
              onChange={(event) => setStartDate(event.target.value)}
              aria-invalid={Boolean(errors.startDate) || undefined}
              aria-describedby={errors.startDate ? "override-start-error" : undefined}
              className="h-10"
            />
          </Field>
          <Field id="override-end" label="End date" error={errors.endDate} required>
            <Input
              id="override-end"
              type="date"
              value={endDate}
              onChange={(event) => setEndDate(event.target.value)}
              aria-invalid={Boolean(errors.endDate) || undefined}
              aria-describedby={errors.endDate ? "override-end-error" : undefined}
              className="h-10"
            />
          </Field>
          <NumberField
            id="override-price"
            label="Nightly rate"
            prefix="₹"
            value={price}
            onChange={setPrice}
            min={1}
            step={100}
            error={errors.nightlyPricePaise}
            required
          />
          <NumberField
            id="override-min-nights"
            label="Min nights"
            value={minNights}
            onChange={setMinNights}
            min={0}
            max={365}
            step={1}
            optional
            hint="Blank = listing default"
            error={errors.minNights}
          />
          <div className="flex flex-col gap-1.5 lg:pt-[22px]">
            <Button type="submit" disabled={pending} className="h-10 w-full">
              {pending ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                  Adding...
                </>
              ) : (
                <>
                  <Plus className="size-4" aria-hidden />
                  Add rate
                </>
              )}
            </Button>
          </div>
        </div>
        {formError ? (
          <p
            role="alert"
            className="mt-3 flex items-start gap-2 text-xs font-medium text-destructive"
          >
            <AlertCircle className="mt-px size-3.5 shrink-0" aria-hidden />
            {formError}
          </p>
        ) : null}
      </form>

      {overrides.length === 0 ? (
        <div className="flex items-center gap-3 rounded-xl border border-dashed border-border px-4 py-4 text-sm text-muted-foreground">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
            <CalendarRange className="size-4" aria-hidden />
          </span>
          No seasonal rates yet. Guests will pay the nightly base price all year.
        </div>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {overrides.map((override) => {
            const deleting = deletingId === override.id;
            return (
              <li
                key={override.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                    <CalendarRange className="size-4" aria-hidden />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground">
                      {formatDateIST(override.startDate)} –{" "}
                      {formatDateIST(override.endDate)}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {formatINR(override.nightlyPricePaise)} / night
                      {override.minNights
                        ? ` · minimum ${override.minNights} ${override.minNights === 1 ? "night" : "nights"}`
                        : ""}
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={deleting || deletingId !== null}
                  onClick={() => void handleDelete(override)}
                  aria-label={`Remove seasonal rate from ${formatDateIST(override.startDate)} to ${formatDateIST(override.endDate)}`}
                  title="Remove seasonal rate"
                  className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                >
                  {deleting ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : (
                    <Trash2 className="size-4" aria-hidden />
                  )}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
