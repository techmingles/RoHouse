"use client";

import {
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

/** Shared label + control + hint/error wrapper used by admin forms. */

export type FieldProps = {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  optional?: boolean;
  className?: string;
  children: ReactNode;
};

export function Field({
  id,
  label,
  hint,
  error,
  required,
  optional,
  className,
  children,
}: FieldProps) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={id}>
        {label}
        {required ? (
          <span className="text-destructive" aria-hidden>
            *
          </span>
        ) : null}
        {optional ? (
          <span className="text-xs font-normal text-muted-foreground">(optional)</span>
        ) : null}
      </Label>
      {children}
      {error ? (
        <p
          id={`${id}-error`}
          role="alert"
          className="text-xs font-medium text-destructive"
        >
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs leading-relaxed text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

function describedBy(
  id: string,
  error: string | undefined,
  hint: string | undefined,
): string | undefined {
  if (error) return `${id}-error`;
  if (hint) return `${id}-hint`;
  return undefined;
}

type TextFieldProps = Omit<ComponentProps<typeof Input>, "id" | "className"> & {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  optional?: boolean;
  className?: string;
  inputClassName?: string;
};

export function TextField({
  id,
  label,
  hint,
  error,
  optional,
  className,
  inputClassName,
  required,
  ...inputProps
}: TextFieldProps) {
  return (
    <Field
      id={id}
      label={label}
      hint={hint}
      error={error}
      required={required}
      optional={optional}
      className={className}
    >
      <Input
        id={id}
        className={cn("h-10", inputClassName)}
        aria-invalid={Boolean(error) || undefined}
        aria-describedby={describedBy(id, error, hint)}
        required={required}
        {...inputProps}
      />
    </Field>
  );
}

type TextareaFieldProps = Omit<ComponentProps<typeof Textarea>, "id" | "className"> & {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  optional?: boolean;
  className?: string;
  textareaClassName?: string;
};

export function TextareaField({
  id,
  label,
  hint,
  error,
  optional,
  className,
  textareaClassName,
  required,
  ...textareaProps
}: TextareaFieldProps) {
  return (
    <Field
      id={id}
      label={label}
      hint={hint}
      error={error}
      required={required}
      optional={optional}
      className={className}
    >
      <Textarea
        id={id}
        className={cn("min-h-28 text-base md:text-sm", textareaClassName)}
        aria-invalid={Boolean(error) || undefined}
        aria-describedby={describedBy(id, error, hint)}
        required={required}
        {...textareaProps}
      />
    </Field>
  );
}

type NumberFieldProps = {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  optional?: boolean;
  className?: string;
  /** Current numeric value (empty / invalid input is passed as 0). */
  value: number;
  onChange: (value: number) => void;
  step?: number | string;
  min?: number;
  max?: number;
  placeholder?: string;
  prefix?: string;
  suffix?: string;
  disabled?: boolean;
};

/**
 * Numeric input with local text state so intermediate values like "12." or
 * an empty field (while retyping) are not clobbered by a numeric prop.
 * Decimals (bathrooms, rupees) and negative/zero typing are passed through;
 * Zod on the client/server decides what is valid.
 */
export function NumberField({
  id,
  label,
  hint,
  error,
  required,
  optional,
  className,
  value,
  onChange,
  step = 1,
  min,
  max,
  placeholder,
  prefix,
  suffix,
  disabled,
}: NumberFieldProps) {
  const [text, setText] = useState(() => (Number.isFinite(value) ? String(value) : ""));
  const lastEmitted = useRef<number | null>(null);

  // Only reset the local text when the parent changes `value` to something we
  // did not just emit (e.g. clearing a form after submit).
  useEffect(() => {
    if (lastEmitted.current === value) return;
    lastEmitted.current = null;
    setText(Number.isFinite(value) ? String(value) : "");
  }, [value]);

  function handleChange(raw: string) {
    setText(raw);
    const trimmed = raw.trim();
    const next = trimmed === "" ? 0 : Number(trimmed);
    const parsed = Number.isFinite(next) ? next : 0;
    lastEmitted.current = parsed;
    onChange(parsed);
  }

  return (
    <Field
      id={id}
      label={label}
      hint={hint}
      error={error}
      required={required}
      optional={optional}
      className={className}
    >
      <div className="relative">
        {prefix ? (
          <span
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground"
            aria-hidden
          >
            {prefix}
          </span>
        ) : null}
        <Input
          id={id}
          type="number"
          inputMode={step === 1 ? "numeric" : "decimal"}
          step={step}
          min={min}
          max={max}
          value={text}
          onChange={(event) => handleChange(event.target.value)}
          placeholder={placeholder}
          disabled={disabled}
          className={cn(
            "h-10",
            prefix && "pl-7",
            suffix && "pr-14",
            "[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none",
          )}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={describedBy(id, error, hint)}
          required={required}
        />
        {suffix ? (
          <span
            className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-muted-foreground"
            aria-hidden
          >
            {suffix}
          </span>
        ) : null}
      </div>
    </Field>
  );
}

/** Inline callout for form-level / server errors. */
export function FormErrorAlert({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn(
        "flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm text-destructive",
        className,
      )}
    >
      {children}
    </div>
  );
}
