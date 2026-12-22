"use client";

import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import {
  AmenitiesStep,
  BasicsStep,
  CapacityStep,
  LocationStep,
  PhotosStep,
  PricingStep,
  RulesStep,
} from "@/components/admin/wizard-step-forms";
import { WizardReviewStep } from "@/components/admin/wizard-review-step";
import {
  WizardFooter,
  WizardHeader,
  WizardStepNav,
  type WizardSaveState,
} from "@/components/admin/wizard-chrome";
import { AdminApiError, adminFetch, fieldErrorsToMap } from "@/lib/admin/client";
import {
  EMPTY_LISTING_FORM,
  getFormPublishChecklist,
  toFormValues,
  toListingPayload,
  validateListingStep,
  type AdminListingPayload,
  type ListingFormValues,
} from "@/lib/admin/listing-form";
import type {
  AdminImageDto,
  AdminListingDto,
  AdminOverrideDto,
  AmenityOption,
  FieldError,
} from "@/lib/admin/listings";
import type { ListingStatus } from "@/lib/generated/prisma/enums";
import {
  WIZARD_STEPS,
  adminListingCreateSchema,
  adminListingUpdateSchema,
  zodFieldErrors,
  type WizardStepId,
} from "@/lib/validation/admin";

/**
 * 8-step listing wizard used by `/admin/listings/new` and
 * `/admin/listings/[id]/edit`. In `new` mode the draft is created when the
 * manager moves past Location (or clicks Save draft); from then on the edit
 * page autosaves valid payloads 1.5s after typing stops.
 */

const STEP_FOR_PATH: Record<string, WizardStepId> = {
  title: "basics",
  description: "basics",
  propertyType: "basics",
  isFeatured: "basics",
  city: "location",
  region: "location",
  state: "location",
  neighborhood: "location",
  addressLine: "location",
  postalCode: "location",
  country: "location",
  latitude: "location",
  longitude: "location",
  maxGuests: "capacity",
  bedrooms: "capacity",
  beds: "capacity",
  bathrooms: "capacity",
  includedGuests: "capacity",
  basePricePaise: "pricing",
  cleaningFeePaise: "pricing",
  extraGuestFeePaise: "pricing",
  weeklyDiscountPct: "pricing",
  monthlyDiscountPct: "pricing",
  images: "photos",
  photos: "photos",
  amenities: "amenities",
  minNights: "rules",
  maxNights: "rules",
  advanceNoticeDays: "rules",
  checkInTime: "rules",
  checkOutTime: "rules",
  instantBook: "rules",
  cancellationPolicy: "rules",
  _form: "basics",
};

function stepForPath(path: string): WizardStepId {
  const root = path.split(".")[0] ?? "";
  return STEP_FOR_PATH[root] ?? "basics";
}

type FormField = keyof ListingFormValues;

const FIELD_ERROR_KEYS: Partial<Record<FormField, string[]>> = {
  region: ["region", "state"],
  basePriceRupees: ["basePricePaise"],
  cleaningFeeRupees: ["cleaningFeePaise"],
  extraGuestFeeRupees: ["extraGuestFeePaise"],
  minNights: ["minNights", "maxNights"],
  maxNights: ["minNights", "maxNights"],
};

function errorKeysForField(field: FormField): string[] {
  return FIELD_ERROR_KEYS[field] ?? [field];
}

/** Publish-checklist paths cleared when a field changes. */
const PUBLISH_PATHS_BY_FIELD: Partial<Record<FormField, string[]>> = {
  title: ["title"],
  description: ["description"],
  city: ["city"],
  region: ["city"],
  neighborhood: ["city"],
  addressLine: ["city"],
  postalCode: ["city"],
  country: ["city"],
  latitude: ["city"],
  longitude: ["city"],
  maxGuests: ["maxGuests"],
  bedrooms: ["maxGuests"],
  beds: ["maxGuests"],
  bathrooms: ["maxGuests"],
  basePriceRupees: ["basePricePaise"],
  cleaningFeeRupees: ["basePricePaise"],
  extraGuestFeeRupees: ["basePricePaise"],
  weeklyDiscountPct: ["basePricePaise"],
  monthlyDiscountPct: ["basePricePaise"],
  minNights: ["maxNights"],
  maxNights: ["maxNights"],
  advanceNoticeDays: ["maxNights"],
  amenities: ["amenities"],
};

function publishPathsForField(field: FormField): string[] {
  return PUBLISH_PATHS_BY_FIELD[field] ?? [];
}

type SaveResult = { ok: boolean; fields: FieldError[]; status: number };

export function ListingWizard({
  mode,
  listing,
  amenities,
  initialStep,
}: {
  mode: "new" | "edit";
  listing: AdminListingDto | null;
  amenities: AmenityOption[];
  initialStep?: WizardStepId;
}) {
  const router = useRouter();

  const [values, setValues] = useState<ListingFormValues>(() =>
    listing
      ? toFormValues(listing)
      : { ...EMPTY_LISTING_FORM, amenities: [...EMPTY_LISTING_FORM.amenities] },
  );
  const [savedJson, setSavedJson] = useState<string>(() =>
    JSON.stringify(
      toListingPayload(listing ? toFormValues(listing) : EMPTY_LISTING_FORM),
    ),
  );
  const [images, setImages] = useState<AdminImageDto[]>(() => listing?.images ?? []);
  const [overrides, setOverrides] = useState<AdminOverrideDto[]>(
    () => listing?.overrides ?? [],
  );
  const [status, setStatus] = useState<ListingStatus>(() => listing?.status ?? "DRAFT");
  const [listingId, setListingId] = useState<string | null>(() => listing?.id ?? null);
  const [slug, setSlug] = useState(() => listing?.slug ?? "");
  const [step, setStep] = useState<WizardStepId>(initialStep ?? "basics");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [publishErrors, setPublishErrors] = useState<FieldError[]>([]);
  const [creatingDraft, setCreatingDraft] = useState(false);
  const [publishing, setPublishing] = useState<"publish" | "unpublish" | null>(null);
  const [saveState, setSaveState] = useState<WizardSaveState>(() =>
    listing ? { kind: "saved", savedAt: 0 } : { kind: "idle" },
  );

  const saveSeqRef = useRef(0);
  const creatingRef = useRef(false);

  const payload = useMemo(() => toListingPayload(values), [values]);
  const payloadJson = useMemo(() => JSON.stringify(payload), [payload]);
  const dirty = payloadJson !== savedJson;
  const hasDraft = listingId !== null;
  const interacting = creatingDraft || publishing !== null;
  const stepIndex = WIZARD_STEPS.findIndex((item) => item.id === step);
  const currentMeta = WIZARD_STEPS[stepIndex] ?? WIZARD_STEPS[0];
  const nextMeta = WIZARD_STEPS[stepIndex + 1];
  const checklist = useMemo(
    () => getFormPublishChecklist(values, images.length),
    [values, images.length],
  );

  const redirectToLogin = useCallback(() => {
    toast.error("Your session has expired. Please sign in again.");
    const next =
      typeof window !== "undefined"
        ? window.location.pathname + window.location.search
        : "/admin/listings";
    router.replace(`/admin/login?next=${encodeURIComponent(next)}`);
  }, [router]);

  function clearErrors(errorKeys: string[], publishPaths: string[]) {
    if (errorKeys.length > 0) {
      setErrors((current) => {
        if (!errorKeys.some((key) => key in current)) return current;
        const next = { ...current };
        for (const key of errorKeys) delete next[key];
        return next;
      });
    }
    if (publishPaths.length > 0) {
      setPublishErrors((current) =>
        current.length === 0
          ? current
          : current.filter((item) => !publishPaths.includes(item.path)),
      );
    }
    setSaveState((current) => (current.kind === "error" ? { kind: "idle" } : current));
  }

  function setField<K extends FormField>(key: K, value: ListingFormValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    clearErrors(errorKeysForField(key), publishPathsForField(key));
  }

  function toggleAmenity(key: string) {
    setValues((current) => ({
      ...current,
      amenities: current.amenities.includes(key)
        ? current.amenities.filter((item) => item !== key)
        : [...current.amenities, key],
    }));
    clearErrors(["amenities"], ["amenities"]);
  }

  /** Children (uploader, seasonal rates) return the refreshed listing DTO. */
  function handleListingFromChild(updated: AdminListingDto) {
    setImages(updated.images);
    setOverrides(updated.overrides);
    setStatus(updated.status);
    setSlug(updated.slug);
    clearErrors(["images"], ["images", "photos"]);
  }

  const savePayload = useCallback(
    async (nextPayload: AdminListingPayload, json: string): Promise<SaveResult> => {
      if (!listingId) return { ok: false, fields: [], status: 0 };
      const seq = saveSeqRef.current + 1;
      saveSeqRef.current = seq;
      setSaveState({ kind: "saving" });
      try {
        const { listing: updated } = await adminFetch<{
          listing: AdminListingDto;
        }>(`/api/admin/listings/${listingId}`, {
          method: "PATCH",
          body: nextPayload,
        });
        if (seq === saveSeqRef.current) {
          setSavedJson(json);
          setStatus(updated.status);
          setSlug(updated.slug);
          setSaveState({ kind: "saved", savedAt: Date.now() });
        }
        return { ok: true, fields: [], status: 200 };
      } catch (caught) {
        if (caught instanceof AdminApiError) {
          if (caught.status === 401) {
            if (seq === saveSeqRef.current) setSaveState({ kind: "idle" });
            redirectToLogin();
            return { ok: false, fields: [], status: 401 };
          }
          const fields: FieldError[] = caught.fields.map((field) => ({
            path: field.path,
            message: field.message,
          }));
          if (seq === saveSeqRef.current) {
            if (fields.length > 0) {
              const map = fieldErrorsToMap(fields);
              setErrors((current) => ({ ...current, ...map }));
            }
            const message = fields[0]?.message ?? caught.message;
            setSaveState({ kind: "error", message: `Couldn't save: ${message}` });
          }
          return { ok: false, fields, status: caught.status };
        }
        if (seq === saveSeqRef.current) {
          setSaveState({
            kind: "error",
            message: "Couldn't save: something went wrong.",
          });
        }
        return { ok: false, fields: [], status: 0 };
      }
    },
    [listingId, redirectToLogin],
  );

  // Autosave (edit mode): 1.5s after the last change, only when the payload
  // passes the PATCH schema so half-typed fields don't spam 422s.
  useEffect(() => {
    if (mode !== "edit" || !listingId) return;
    if (payloadJson === savedJson) return;
    if (!adminListingUpdateSchema.safeParse(payload).success) return;
    const timer = window.setTimeout(() => {
      void savePayload(payload, payloadJson);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [mode, listingId, payload, payloadJson, savedJson, savePayload]);

  // Warn before leaving the tab while there are unsaved edits.
  useEffect(() => {
    if (mode !== "edit" || !dirty) return;
    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [mode, dirty]);

  function showStep(next: WizardStepId) {
    setStep(next);
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (next === "basics") url.searchParams.delete("step");
    else url.searchParams.set("step", next);
    window.history.replaceState(null, "", `${url.pathname}${url.search}`);
  }

  function jumpToPath(path: string) {
    const target = stepForPath(path);
    if (target !== step) showStep(target);
  }

  async function ensureDraft(target: WizardStepId) {
    if (creatingRef.current || publishing !== null) return;
    creatingRef.current = true;
    setCreatingDraft(true);
    try {
      const nextPayload = toListingPayload(values);
      const parsed = adminListingCreateSchema.safeParse(nextPayload);
      if (!parsed.success) {
        const map = zodFieldErrors(parsed.error);
        setErrors(map);
        setPublishErrors([]);
        const firstPath = Object.keys(map)[0];
        const targetStep = firstPath ? stepForPath(firstPath) : "basics";
        if (targetStep !== step) showStep(targetStep);
        toast.error("Add the missing details before creating the draft.", {
          description: firstPath ? map[firstPath] : undefined,
        });
        return;
      }

      const { listing: created } = await adminFetch<{
        listing: AdminListingDto;
      }>("/api/admin/listings", { method: "POST", body: nextPayload });
      const savedValues = toFormValues(created);
      setListingId(created.id);
      setSlug(created.slug);
      setStatus(created.status);
      setValues(savedValues);
      setImages(created.images);
      setOverrides(created.overrides);
      setSavedJson(JSON.stringify(toListingPayload(savedValues)));
      setSaveState({ kind: "saved", savedAt: Date.now() });
      setErrors({});
      setPublishErrors([]);
      toast.success("Draft created.", {
        description: "Keep adding details - changes save automatically.",
      });
      router.replace(
        target === "basics"
          ? `/admin/listings/${created.id}/edit`
          : `/admin/listings/${created.id}/edit?step=${target}`,
      );
    } catch (caught) {
      if (caught instanceof AdminApiError) {
        if (caught.status === 401) {
          redirectToLogin();
          return;
        }
        if (caught.status === 422 && caught.fields.length > 0) {
          setErrors(fieldErrorsToMap(caught.fields));
          const first = caught.fields[0];
          if (first) {
            const targetStep = stepForPath(first.path);
            if (targetStep !== step) showStep(targetStep);
          }
          toast.error("Add the missing details before creating the draft.", {
            description: first?.message,
          });
          return;
        }
        toast.error("Couldn't create the draft.", {
          description: caught.message,
        });
        return;
      }
      toast.error("Couldn't create the draft. Please try again.");
    } finally {
      creatingRef.current = false;
      setCreatingDraft(false);
    }
  }

  async function goToStep(next: WizardStepId) {
    if (next === step || interacting) return;
    const toIndex = WIZARD_STEPS.findIndex((item) => item.id === next);
    if (toIndex < 0) return;

    if (!hasDraft) {
      if (toIndex <= 1) {
        if (toIndex > stepIndex && step === "basics") {
          const result = validateListingStep("basics", values);
          if (!result.ok) {
            setErrors(result.errors);
            toast.error("Fix the highlighted fields to continue.");
            return;
          }
          setErrors({});
        }
        showStep(next);
        return;
      }
      await ensureDraft(next);
      return;
    }

    if (toIndex > stepIndex) {
      const result = validateListingStep(step, values);
      if (!result.ok) {
        setErrors(result.errors);
        toast.error("Fix the highlighted fields to continue.");
        return;
      }
    }
    showStep(next);
  }

  function handleBack() {
    if (interacting || stepIndex <= 0) return;
    const previous = WIZARD_STEPS[stepIndex - 1];
    if (previous) showStep(previous.id);
  }

  function handleContinue() {
    if (!nextMeta) return;
    void goToStep(nextMeta.id);
  }

  async function handleSaveDraft() {
    if (interacting) return;
    if (!hasDraft) {
      await ensureDraft(step);
      return;
    }
    if (saveState.kind === "saving") return;
    const parsed = adminListingUpdateSchema.safeParse(payload);
    if (!parsed.success) {
      const map = zodFieldErrors(parsed.error);
      setErrors(map);
      const firstPath = Object.keys(map)[0];
      toast.error("Fix the highlighted fields to save.");
      if (firstPath) jumpToPath(firstPath);
      return;
    }
    setErrors({});
    setPublishErrors([]);
    const result = await savePayload(payload, payloadJson);
    if (result.ok) {
      toast.success("Draft saved.");
      return;
    }
    if (result.status === 401) return;
    const first = result.fields[0];
    if (first) {
      toast.error("Couldn't save your changes.", { description: first.message });
      jumpToPath(first.path);
      return;
    }
    toast.error("Couldn't save your changes.", {
      description: "Check your connection and try again.",
    });
  }

  async function handlePublish() {
    if (!listingId || publishing) return;
    setPublishErrors([]);
    const parsed = adminListingUpdateSchema.safeParse(payload);
    if (!parsed.success) {
      const map = zodFieldErrors(parsed.error);
      setErrors(map);
      const fields: FieldError[] = Object.entries(map).map(([path, message]) => ({
        path,
        message,
      }));
      setPublishErrors(fields);
      toast.error("This listing isn't ready to publish yet.", {
        description: fields[0]?.message,
      });
      if (fields[0]) jumpToPath(fields[0].path);
      return;
    }
    const failing = checklist.filter((item) => !item.ok);
    if (failing.length > 0) {
      setErrors({});
      setPublishErrors(
        failing.map((item) => ({ path: item.path, message: item.message })),
      );
      toast.error("This listing isn't ready to publish yet.", {
        description: failing[0]?.message,
      });
      return;
    }

    setErrors({});
    setPublishing("publish");
    try {
      const { listing: updated } = await adminFetch<{
        listing: AdminListingDto;
      }>(`/api/admin/listings/${listingId}`, {
        method: "PATCH",
        body: { ...payload, status: "PUBLISHED" },
      });
      saveSeqRef.current += 1;
      setSavedJson(payloadJson);
      setStatus(updated.status);
      setSlug(updated.slug);
      setPublishErrors([]);
      setSaveState({ kind: "saved", savedAt: Date.now() });
      toast.success("Listing published!", {
        description: "It's live on the public site now.",
      });
    } catch (caught) {
      if (caught instanceof AdminApiError) {
        if (caught.status === 401) {
          redirectToLogin();
          return;
        }
        if (caught.status === 422 && caught.fields.length > 0) {
          const fields: FieldError[] = caught.fields.map((field) => ({
            path: field.path,
            message: field.message,
          }));
          setPublishErrors(fields);
          setErrors(fieldErrorsToMap(fields));
          toast.error("This listing isn't ready to publish yet.", {
            description: fields[0]?.message,
          });
          return;
        }
        setPublishErrors([{ path: "", message: caught.message }]);
        toast.error("Couldn't publish this listing.", {
          description: caught.message,
        });
        return;
      }
      setPublishErrors([
        { path: "", message: "Something went wrong. Please try again." },
      ]);
      toast.error("Couldn't publish this listing. Please try again.");
    } finally {
      setPublishing(null);
    }
  }

  async function handleUnpublish() {
    if (!listingId || publishing) return;
    const parsed = adminListingUpdateSchema.safeParse(payload);
    if (!parsed.success) {
      const map = zodFieldErrors(parsed.error);
      setErrors(map);
      const firstPath = Object.keys(map)[0];
      toast.error("Fix the highlighted fields before unpublishing.");
      if (firstPath) jumpToPath(firstPath);
      return;
    }
    setPublishErrors([]);
    setPublishing("unpublish");
    try {
      const { listing: updated } = await adminFetch<{
        listing: AdminListingDto;
      }>(`/api/admin/listings/${listingId}`, {
        method: "PATCH",
        body: { ...payload, status: "DRAFT" },
      });
      saveSeqRef.current += 1;
      setSavedJson(payloadJson);
      setStatus(updated.status);
      setSlug(updated.slug);
      setSaveState({ kind: "saved", savedAt: Date.now() });
      toast.success("Listing unpublished.", {
        description: "It's hidden from the public site until you publish again.",
      });
    } catch (caught) {
      if (caught instanceof AdminApiError) {
        if (caught.status === 401) {
          redirectToLogin();
          return;
        }
        if (caught.status === 422 && caught.fields.length > 0) {
          const fields: FieldError[] = caught.fields.map((field) => ({
            path: field.path,
            message: field.message,
          }));
          setPublishErrors(fields);
          setErrors(fieldErrorsToMap(fields));
          toast.error("Couldn't unpublish this listing.", {
            description: fields[0]?.message,
          });
          return;
        }
        toast.error("Couldn't unpublish this listing.", {
          description: caught.message,
        });
        return;
      }
      toast.error("Couldn't unpublish this listing. Please try again.");
    } finally {
      setPublishing(null);
    }
  }

  function isStepComplete(id: WizardStepId): boolean {
    const index = WIZARD_STEPS.findIndex((item) => item.id === id);
    if (index < 0 || index >= stepIndex) return false;
    if (id === "photos") return images.length >= 1;
    if (id === "review") return false;
    return validateListingStep(id, values).ok;
  }

  let stepContent: ReactNode = null;
  switch (step) {
    case "basics":
      stepContent = <BasicsStep values={values} errors={errors} onChange={setField} />;
      break;
    case "location":
      stepContent = (
        <LocationStep values={values} errors={errors} onChange={setField} />
      );
      break;
    case "capacity":
      stepContent = (
        <CapacityStep values={values} errors={errors} onChange={setField} />
      );
      break;
    case "pricing":
      stepContent = <PricingStep values={values} errors={errors} onChange={setField} />;
      break;
    case "photos":
      stepContent = (
        <PhotosStep
          listingId={listingId}
          images={images}
          errors={errors}
          creatingDraft={creatingDraft}
          onEnsureDraft={() => void ensureDraft(step)}
          onListing={handleListingFromChild}
        />
      );
      break;
    case "amenities":
      stepContent = (
        <AmenitiesStep
          values={values}
          errors={errors}
          amenities={amenities}
          onToggle={toggleAmenity}
        />
      );
      break;
    case "rules":
      stepContent = (
        <RulesStep
          values={values}
          errors={errors}
          onChange={setField}
          listingId={listingId}
          overrides={overrides}
          onListing={handleListingFromChild}
        />
      );
      break;
    case "review":
      stepContent = (
        <WizardReviewStep
          values={values}
          images={images}
          amenities={amenities}
          status={status}
          slug={slug}
          checklist={checklist}
          publishErrors={publishErrors}
          publishing={publishing}
          interacting={interacting}
          onJumpToPath={jumpToPath}
          onPublish={() => void handlePublish()}
          onUnpublish={() => void handleUnpublish()}
        />
      );
      break;
    default:
      stepContent = null;
  }

  const continueLabel =
    !hasDraft && nextMeta && stepIndex >= 1 ? "Create draft & continue" : "Continue";
  const saveDisabled = hasDraft ? !dirty || saveState.kind === "saving" : false;

  return (
    <div className="space-y-5">
      <WizardHeader
        listingId={listingId}
        title={values.title}
        status={status}
        slug={slug}
        step={step}
        saveState={saveState}
        dirty={dirty}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[228px_minmax(0,1fr)]">
        <aside className="hidden lg:block">
          <div className="sticky top-6 rounded-xl border border-border bg-card p-2 shadow-sm">
            <WizardStepNav
              current={step}
              isComplete={isStepComplete}
              onSelect={(id) => void goToStep(id)}
              disabled={interacting}
              variant="sidebar"
            />
          </div>
        </aside>

        <div className="min-w-0 space-y-4">
          <div className="rounded-xl border border-border bg-card px-2 py-2 shadow-sm lg:hidden">
            <WizardStepNav
              current={step}
              isComplete={isStepComplete}
              onSelect={(id) => void goToStep(id)}
              disabled={interacting}
              variant="mobile"
            />
          </div>

          <section className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
            <div className="border-b border-border px-4 py-4 md:px-6">
              <h2 className="text-base font-semibold text-foreground">
                {currentMeta.label}
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {currentMeta.description}
              </p>
            </div>
            <div className="px-4 py-5 md:px-6 md:py-6">{stepContent}</div>
            <WizardFooter
              onBack={handleBack}
              onSaveDraft={() => void handleSaveDraft()}
              onContinue={handleContinue}
              showBack={stepIndex > 0}
              showContinue={step !== "review"}
              continueLabel={continueLabel}
              busy={interacting}
              backDisabled={interacting}
              saveDisabled={saveDisabled}
            />
          </section>

          {step !== "review" ? (
            <p className="text-xs leading-relaxed text-muted-foreground">
              {hasDraft
                ? "Changes save automatically after you pause typing. Use Save draft to save right away."
                : "Your draft is created when you continue past Location. Nothing is visible publicly until you publish."}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
