"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import {
  Globe2,
  Loader2,
  Lock,
  Percent,
  Save,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import { handleAdminError } from "@/components/admin/errors";
import { Field, TextField } from "@/components/admin/form-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AdminApiError, adminFetch, fieldErrorsToMap } from "@/lib/admin/client";
import type {
  SettingsPageData,
  SettingsProfile,
  WorkspaceSettingsValues,
} from "@/lib/admin/settings";
import { CANCELLATION_POLICIES, type CancellationPolicyKey } from "@/lib/constants";
import { CANCELLATION_POLICY_KEYS } from "@/lib/validation/admin";
import {
  GSTIN_PATTERN,
  SERVICE_FEE_PCT_MAX,
  SERVICE_FEE_PCT_MIN,
  TAX_PCT_MAX,
  TAX_PCT_MIN,
  phoneToLocal,
} from "@/lib/validation/admin-settings";
import { formatDateTimeIST, normalizeIndianPhone } from "@/lib/utils";

type ProfileErrors = { name?: string; phone?: string };
type FeesErrors = { serviceFeePct?: string; taxPct?: string; gstin?: string };
type PolicyErrors = {
  defaultCancellationPolicy?: string;
  notificationEmail?: string;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function SectionCard({
  icon: Icon,
  title,
  description,
  children,
  footer,
}: {
  icon: typeof UserRound;
  title: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
      <div className="flex items-start gap-3 border-b border-border px-5 py-4">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
          <Icon className="size-4" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-foreground">{title}</h2>
          <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
            {description}
          </p>
        </div>
      </div>
      <div className="space-y-4 px-5 py-4">{children}</div>
      {footer ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/30 px-5 py-3">
          {footer}
        </div>
      ) : null}
    </section>
  );
}

function SaveButton({
  saving,
  disabled,
  label,
  form,
}: {
  saving: boolean;
  disabled?: boolean;
  label: string;
  form: string;
}) {
  return (
    <Button type="submit" form={form} size="sm" disabled={saving || disabled}>
      {saving ? (
        <Loader2 className="size-4 animate-spin" aria-hidden />
      ) : (
        <Save className="size-4" aria-hidden />
      )}
      {label}
    </Button>
  );
}

/**
 * Workspace + profile settings form.
 *
 * - All admins can edit their own profile (name + Indian mobile).
 * - Workspace defaults (service fee %, GST %, GSTIN, default cancellation
 *   policy, notification email) are ADMIN-only; managers see them read-only.
 * Each section saves only its own fields and maps server field errors inline.
 */
export function SettingsForm({
  initialProfile,
  initialSettings,
  canEditWorkspace,
}: {
  initialProfile: SettingsProfile;
  initialSettings: WorkspaceSettingsValues;
  canEditWorkspace: boolean;
}) {
  const router = useRouter();
  const locked = !canEditWorkspace;

  const [profile, setProfile] = useState(initialProfile);
  const [name, setName] = useState(initialProfile.name);
  const [phoneLocal, setPhoneLocal] = useState(phoneToLocal(initialProfile.phone));
  const [profileErrors, setProfileErrors] = useState<ProfileErrors>({});
  const [savingProfile, setSavingProfile] = useState(false);

  const [settings, setSettings] = useState(initialSettings);
  const [serviceFee, setServiceFee] = useState(String(initialSettings.serviceFeePct));
  const [taxPct, setTaxPct] = useState(String(initialSettings.taxPct));
  const [gstin, setGstin] = useState(initialSettings.gstin ?? "");
  const [feesErrors, setFeesErrors] = useState<FeesErrors>({});
  const [savingFees, setSavingFees] = useState(false);

  const [policy, setPolicy] = useState<CancellationPolicyKey>(
    initialSettings.defaultCancellationPolicy as CancellationPolicyKey,
  );
  const [notificationEmail, setNotificationEmail] = useState(
    initialSettings.notificationEmail ?? "",
  );
  const [policyErrors, setPolicyErrors] = useState<PolicyErrors>({});
  const [savingPolicies, setSavingPolicies] = useState(false);

  const roleLabel = profile.role === "ADMIN" ? "Administrator" : "Property manager";
  const savedLabel = settings.updatedAt
    ? formatDateTimeIST(settings.updatedAt)
    : "Using defaults — not saved yet";
  const selectedPolicy = CANCELLATION_POLICIES[policy];

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingProfile) return;
    const errors: ProfileErrors = {};
    const trimmedName = name.trim();
    if (trimmedName.length < 2) errors.name = "Enter your full name.";
    if (!normalizeIndianPhone(phoneLocal)) {
      errors.phone = "Enter a valid 10-digit Indian mobile number.";
    }
    setProfileErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSavingProfile(true);
    try {
      const data = await adminFetch<SettingsPageData>("/api/admin/settings", {
        method: "PATCH",
        body: { profile: { name: trimmedName, phone: phoneLocal.trim() } },
      });
      setProfile(data.profile);
      setName(data.profile.name);
      setPhoneLocal(phoneToLocal(data.profile.phone));
      toast.success("Profile updated.");
      router.refresh();
    } catch (error) {
      if (error instanceof AdminApiError) {
        const fields = fieldErrorsToMap(error.fields);
        setProfileErrors({
          ...(fields["profile.name"] ? { name: fields["profile.name"] } : {}),
          ...(fields["profile.phone"] ? { phone: fields["profile.phone"] } : {}),
        });
      }
      handleAdminError(error, router, "/admin/settings");
    } finally {
      setSavingProfile(false);
    }
  }

  async function saveFees(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingFees || locked) return;
    const errors: FeesErrors = {};
    const feeNumber = Number(serviceFee);
    if (
      serviceFee.trim() === "" ||
      !Number.isInteger(feeNumber) ||
      feeNumber < SERVICE_FEE_PCT_MIN ||
      feeNumber > SERVICE_FEE_PCT_MAX
    ) {
      errors.serviceFeePct = `Enter a whole number between ${SERVICE_FEE_PCT_MIN} and ${SERVICE_FEE_PCT_MAX}%.`;
    }
    const taxNumber = Number(taxPct);
    if (
      taxPct.trim() === "" ||
      !Number.isInteger(taxNumber) ||
      taxNumber < TAX_PCT_MIN ||
      taxNumber > TAX_PCT_MAX
    ) {
      errors.taxPct = `Enter a whole number between ${TAX_PCT_MIN} and ${TAX_PCT_MAX}%.`;
    }
    const gstinUpper = gstin.trim().toUpperCase();
    if (gstinUpper && !GSTIN_PATTERN.test(gstinUpper)) {
      errors.gstin = "Enter a valid 15-character GSTIN, e.g. 27AAPFU0939F1ZV.";
    }
    setFeesErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSavingFees(true);
    try {
      const data = await adminFetch<SettingsPageData>("/api/admin/settings", {
        method: "PATCH",
        body: {
          serviceFeePct: feeNumber,
          taxPct: taxNumber,
          gstin: gstinUpper,
        },
      });
      setSettings(data.settings);
      setServiceFee(String(data.settings.serviceFeePct));
      setTaxPct(String(data.settings.taxPct));
      setGstin(data.settings.gstin ?? "");
      toast.success("Fees and taxes updated.", {
        description: "New quotes and bookings use these rates immediately.",
      });
      router.refresh();
    } catch (error) {
      if (error instanceof AdminApiError) {
        const fields = fieldErrorsToMap(error.fields);
        setFeesErrors({
          ...(fields.serviceFeePct ? { serviceFeePct: fields.serviceFeePct } : {}),
          ...(fields.taxPct ? { taxPct: fields.taxPct } : {}),
          ...(fields.gstin ? { gstin: fields.gstin } : {}),
        });
      }
      handleAdminError(error, router, "/admin/settings");
    } finally {
      setSavingFees(false);
    }
  }

  async function savePolicies(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingPolicies || locked) return;
    const errors: PolicyErrors = {};
    if (!(CANCELLATION_POLICY_KEYS as readonly string[]).includes(policy)) {
      errors.defaultCancellationPolicy = "Choose a cancellation policy.";
    }
    const emailTrim = notificationEmail.trim().toLowerCase();
    if (emailTrim && !EMAIL_RE.test(emailTrim)) {
      errors.notificationEmail = "Enter a valid email address.";
    }
    setPolicyErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSavingPolicies(true);
    try {
      const data = await adminFetch<SettingsPageData>("/api/admin/settings", {
        method: "PATCH",
        body: {
          defaultCancellationPolicy: policy,
          notificationEmail: emailTrim,
        },
      });
      setSettings(data.settings);
      setPolicy(data.settings.defaultCancellationPolicy as CancellationPolicyKey);
      setNotificationEmail(data.settings.notificationEmail ?? "");
      toast.success("Policies updated.");
      router.refresh();
    } catch (error) {
      if (error instanceof AdminApiError) {
        const fields = fieldErrorsToMap(error.fields);
        setPolicyErrors({
          ...(fields.defaultCancellationPolicy
            ? { defaultCancellationPolicy: fields.defaultCancellationPolicy }
            : {}),
          ...(fields.notificationEmail
            ? { notificationEmail: fields.notificationEmail }
            : {}),
        });
      }
      handleAdminError(error, router, "/admin/settings");
    } finally {
      setSavingPolicies(false);
    }
  }

  return (
    <div className="max-w-3xl space-y-4">
      {locked ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-warning"
        >
          <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
          <div>
            <p className="font-medium">
              Workspace settings are view-only for property managers.
            </p>
            <p className="mt-0.5 text-xs opacity-90">
              You can update your own profile. Fees, GST, GSTIN, cancellation policy and
              notification email can only be changed by an administrator.
            </p>
          </div>
        </div>
      ) : null}

      {/* Profile */}
      <SectionCard
        icon={UserRound}
        title="Your profile"
        description="Shown on audit log entries and internal admin surfaces."
        footer={
          <>
            <p className="text-xs text-muted-foreground">
              Signed in as{" "}
              <span className="font-medium text-foreground">{profile.email}</span>
            </p>
            <SaveButton
              saving={savingProfile}
              label="Save profile"
              form="settings-profile-form"
            />
          </>
        }
      >
        <form
          id="settings-profile-form"
          onSubmit={saveProfile}
          noValidate
          className="space-y-4"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              id="settings-name"
              label="Full name"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (profileErrors.name) {
                  setProfileErrors((current) => ({ ...current, name: undefined }));
                }
              }}
              placeholder="Your full name"
              autoComplete="name"
              disabled={savingProfile}
              error={profileErrors.name}
              required
            />
            <Field
              id="settings-phone"
              label="Mobile number"
              error={profileErrors.phone}
              hint="10-digit Indian mobile number. Used for internal contact only."
              required
            >
              <div className="relative">
                <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">
                  +91
                </span>
                <Input
                  id="settings-phone"
                  type="tel"
                  inputMode="numeric"
                  value={phoneLocal}
                  onChange={(event) => {
                    setPhoneLocal(event.target.value);
                    if (profileErrors.phone) {
                      setProfileErrors((current) => ({ ...current, phone: undefined }));
                    }
                  }}
                  placeholder="98765 43210"
                  autoComplete="tel-national"
                  disabled={savingProfile}
                  aria-invalid={Boolean(profileErrors.phone) || undefined}
                  aria-describedby={
                    profileErrors.phone ? "settings-phone-error" : "settings-phone-hint"
                  }
                  className="h-10 pl-11"
                />
              </div>
            </Field>
          </div>
          <Field
            id="settings-email"
            label="Email"
            hint="Email is used to sign in and can't be changed here."
          >
            <Input
              id="settings-email"
              type="email"
              value={profile.email}
              readOnly
              disabled
              aria-describedby="settings-email-hint"
              className="h-10 disabled:cursor-not-allowed disabled:opacity-70"
            />
          </Field>
        </form>
      </SectionCard>

      {/* Fees & taxes */}
      <SectionCard
        icon={Percent}
        title="Fees & taxes"
        description="Default percentages applied to new quotes and bookings. Existing bookings keep the amounts they were confirmed with."
        footer={
          <>
            <p className="text-xs text-muted-foreground">
              {locked
                ? "Only administrators can change fees and taxes."
                : "Applies immediately to public search quotes, checkout and admin bookings."}
            </p>
            <SaveButton
              saving={savingFees}
              disabled={locked}
              label="Save fees & taxes"
              form="settings-fees-form"
            />
          </>
        }
      >
        <form
          id="settings-fees-form"
          onSubmit={saveFees}
          noValidate
          className="space-y-4"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              id="settings-service-fee"
              label="Service fee (%)"
              type="number"
              inputMode="numeric"
              min={SERVICE_FEE_PCT_MIN}
              max={SERVICE_FEE_PCT_MAX}
              step={1}
              value={serviceFee}
              onChange={(event) => {
                setServiceFee(event.target.value);
                if (feesErrors.serviceFeePct) {
                  setFeesErrors((current) => ({
                    ...current,
                    serviceFeePct: undefined,
                  }));
                }
              }}
              placeholder="12"
              hint={`Whole percent, ${SERVICE_FEE_PCT_MIN}–${SERVICE_FEE_PCT_MAX}. Added to guest quotes.`}
              disabled={locked || savingFees}
              error={feesErrors.serviceFeePct}
            />
            <TextField
              id="settings-tax-pct"
              label="GST (%)"
              type="number"
              inputMode="numeric"
              min={TAX_PCT_MIN}
              max={TAX_PCT_MAX}
              step={1}
              value={taxPct}
              onChange={(event) => {
                setTaxPct(event.target.value);
                if (feesErrors.taxPct) {
                  setFeesErrors((current) => ({ ...current, taxPct: undefined }));
                }
              }}
              placeholder="0"
              hint={`Whole percent, ${TAX_PCT_MIN}–${TAX_PCT_MAX}. Applied after the service fee.`}
              disabled={locked || savingFees}
              error={feesErrors.taxPct}
            />
          </div>
          <TextField
            id="settings-gstin"
            label="GSTIN"
            optional
            value={gstin}
            onChange={(event) => {
              setGstin(event.target.value.toUpperCase());
              if (feesErrors.gstin) {
                setFeesErrors((current) => ({ ...current, gstin: undefined }));
              }
            }}
            placeholder="27AAPFU0939F1ZV"
            maxLength={15}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            inputClassName="font-mono tracking-wide"
            hint="Optional 15-character GSTIN printed on receipts. Leave blank if not registered."
            disabled={locked || savingFees}
            error={feesErrors.gstin}
            className="sm:max-w-sm"
          />
        </form>
      </SectionCard>

      {/* Policies & notifications */}
      <SectionCard
        icon={ShieldCheck}
        title="Policies & notifications"
        description="Default cancellation policy for new stays and where internal booking notifications are sent."
        footer={
          <>
            <p className="text-xs text-muted-foreground">
              {locked
                ? "Only administrators can change policies and notifications."
                : "New stays inherit the default policy unless overridden."}
            </p>
            <SaveButton
              saving={savingPolicies}
              disabled={locked}
              label="Save policies"
              form="settings-policies-form"
            />
          </>
        }
      >
        <form
          id="settings-policies-form"
          onSubmit={savePolicies}
          noValidate
          className="space-y-4"
        >
          <Field
            id="settings-policy"
            label="Default cancellation policy"
            error={policyErrors.defaultCancellationPolicy}
          >
            <Select
              value={policy}
              onValueChange={(value) => {
                setPolicy(value as CancellationPolicyKey);
                if (policyErrors.defaultCancellationPolicy) {
                  setPolicyErrors((current) => ({
                    ...current,
                    defaultCancellationPolicy: undefined,
                  }));
                }
              }}
              disabled={locked || savingPolicies}
            >
              <SelectTrigger
                id="settings-policy"
                aria-invalid={
                  Boolean(policyErrors.defaultCancellationPolicy) || undefined
                }
                className="h-10 w-full border-input bg-transparent sm:max-w-sm"
              >
                <SelectValue placeholder="Choose a policy" />
              </SelectTrigger>
              <SelectContent>
                {CANCELLATION_POLICY_KEYS.map((key) => (
                  <SelectItem key={key} value={key}>
                    {CANCELLATION_POLICIES[key].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
            <span className="font-medium text-foreground">{selectedPolicy.label}:</span>{" "}
            {selectedPolicy.summary}
          </p>
          <TextField
            id="settings-notification-email"
            label="Booking notification email"
            optional
            type="email"
            inputMode="email"
            value={notificationEmail}
            onChange={(event) => {
              setNotificationEmail(event.target.value);
              if (policyErrors.notificationEmail) {
                setPolicyErrors((current) => ({
                  ...current,
                  notificationEmail: undefined,
                }));
              }
            }}
            placeholder="bookings@yourcompany.in"
            autoComplete="off"
            hint="Internal inbox copied on new bookings and cancellations. Leave blank to disable."
            disabled={locked || savingPolicies}
            error={policyErrors.notificationEmail}
            className="sm:max-w-md"
          />
        </form>
      </SectionCard>

      {/* Read-only workspace facts */}
      <SectionCard
        icon={Globe2}
        title="Workspace"
        description="Fixed for the India launch — all stay dates, times and reports use Indian Standard Time."
      >
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-muted-foreground">Timezone</dt>
            <dd className="mt-0.5 font-medium text-foreground">
              Asia/Kolkata (IST, UTC+5:30)
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Currency</dt>
            <dd className="mt-0.5 font-medium text-foreground">
              Indian Rupee (INR, ₹) — amounts stored in paise
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Your role</dt>
            <dd className="mt-0.5 font-medium text-foreground">{roleLabel}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Settings last saved</dt>
            <dd className="mt-0.5 font-medium text-foreground">{savedLabel}</dd>
          </div>
        </dl>
      </SectionCard>
    </div>
  );
}
