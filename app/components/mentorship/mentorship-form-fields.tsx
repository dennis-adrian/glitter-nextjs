"use client";

import { ExternalLinkIcon, PlusIcon, Trash2Icon } from "lucide-react";
import type { ReactNode } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import { PhoneInput as InternationalPhoneInput } from "react-international-phone";
import "react-international-phone/style.css";
import "@/app/components/form/fields/styles.css";

import BrandIcon from "@/app/components/brand-icon";
import { Button } from "@/app/components/ui/button";
import { Checkbox } from "@/app/components/ui/checkbox";
import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  useFormField,
} from "@/app/components/ui/form";
import { Input } from "@/app/components/ui/input";
import {
  MENTORSHIP_COPY,
  MENTORSHIP_MAX_SOCIAL_LINKS,
  MENTORSHIP_SOCIAL_PLATFORMS,
  type MentorshipSocialRow,
} from "@/app/lib/mentorship/definitions";
import {
  mentorshipSocialUrl,
  mentorshipTextLength,
} from "@/app/lib/mentorship/schema";
import { cn } from "@/app/lib/utils";

/**
 * Field building blocks for the steps of /apadrinamiento/postular, after
 * the volunteer form's. Each wires its control to the label, hint and error
 * through ui/form, so every control has a real label, `aria-invalid` and
 * `aria-describedby`, and a step can find and focus its first error.
 *
 * Optional fields say "(opcional)" in their label, as the mockups do, so
 * required ones carry no asterisk; they are announced with `aria-required`.
 */

/** Inputs and selects are 44px tall: a phone-sized touch target. */
const controlClassName = "h-11 bg-card text-base md:text-sm";
const itemClassName = "grid min-w-0 content-start gap-2";
const labelClassName = "leading-5 break-words text-brand-ink";
const hintClassName = "leading-5 break-words";

export function TextField({
  name,
  label,
  hint,
  required,
  ...inputProps
}: {
  name: string;
  label: string;
  hint?: ReactNode;
  required?: boolean;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "name" | "required">) {
  return (
    <FormField
      name={name}
      render={({ field }) => (
        <FormItem className={itemClassName}>
          <FormLabel className={labelClassName}>{label}</FormLabel>
          <FormControl>
            <Input
              {...inputProps}
              {...field}
              value={field.value ?? ""}
              aria-required={required || undefined}
              className={cn(
                controlClassName,
                // iOS gives a date field a width of its own and centres its
                // value: without these it runs past the card.
                inputProps.type === "date" &&
                  "block max-w-full min-w-0 appearance-none text-left [&::-webkit-date-and-time-value]:text-left",
              )}
            />
          </FormControl>
          {hint ? (
            <FormDescription className={hintClassName}>{hint}</FormDescription>
          ) : null}
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

export function TextAreaField({
  name,
  label,
  placeholder,
  maxLength,
  rows = 4,
  counter,
  required,
}: {
  name: string;
  label: string;
  placeholder?: string;
  maxLength: number;
  rows?: number;
  /** Shows "0 de 500" under the field. */
  counter?: boolean;
  required?: boolean;
}) {
  return (
    <FormField
      name={name}
      render={({ field }) => {
        // No native `maxLength`: it counts UTF-16 units, so it would stop
        // an answer with emoji short of the limit the schema applies.
        const length = mentorshipTextLength(String(field.value ?? "").trim());
        return (
          <FormItem className={itemClassName}>
            <FormLabel className={labelClassName}>{label}</FormLabel>
            <FormControl>
              <textarea
                {...field}
                value={field.value ?? ""}
                placeholder={placeholder}
                rows={rows}
                aria-required={required || undefined}
                className="w-full resize-none rounded-md border border-input bg-card px-3 py-2 text-base ring-offset-background placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none md:text-sm"
              />
            </FormControl>
            {counter ? (
              <FormDescription
                className={cn(
                  "text-right tabular-nums",
                  length > maxLength && "font-semibold text-destructive",
                )}
              >
                {length} de {maxLength}
              </FormDescription>
            ) : null}
            <FormMessage />
          </FormItem>
        );
      }}
    />
  );
}

/** A native select: the phone's own picker, and a real label. */
export function SelectField({
  name,
  label,
  options,
  placeholder,
  required,
}: {
  name: string;
  label: string;
  options: readonly { value: string; label: string }[];
  placeholder: string;
  required?: boolean;
}) {
  return (
    <FormField
      name={name}
      render={({ field }) => (
        <FormItem className={itemClassName}>
          <FormLabel className={labelClassName}>{label}</FormLabel>
          <FormControl>
            <select
              {...field}
              value={field.value ?? ""}
              aria-required={required || undefined}
              className={cn(
                "w-full min-w-0 rounded-md border border-input px-3 ring-offset-background focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none",
                controlClassName,
                !field.value && "text-muted-foreground",
              )}
            >
              <option value="" disabled>
                {placeholder}
              </option>
              {options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

const externalLinkClassName =
  "inline-flex min-h-11 max-w-full min-w-0 items-center gap-1.5 text-sm font-semibold text-primary hover:underline";

/**
 * Opens what was typed in a new tab, so the person sees for themselves that
 * the link leads where they mean. Nothing here can check that for them.
 */
export function TryLink({ href, label }: { href: string; label: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={externalLinkClassName}
    >
      <ExternalLinkIcon className="size-4 flex-none" aria-hidden />
      <span className="min-w-0 wrap-anywhere">{label}</span>
    </a>
  );
}

/**
 * "Otras redes": one row per network, added one at a time. Each row is the
 * network and a username or a link to the profile, and offers the profile
 * it resolves to.
 */
export function SocialLinksField({ name }: { name: string }) {
  const { control, setValue, getValues } = useFormContext();
  const rows: MentorshipSocialRow[] = useWatch({ control, name }) ?? [];

  // Removing a row shifts the ones after it, so errors are worked out again.
  function update(next: MentorshipSocialRow[], shouldValidate = false) {
    setValue(name, next, { shouldDirty: true, shouldValidate });
  }

  function addRow() {
    const current: MentorshipSocialRow[] = getValues(name) ?? [];
    // The first network not listed yet; any of them may repeat.
    const platform =
      MENTORSHIP_SOCIAL_PLATFORMS.find(
        (candidate) => !current.some((row) => row.platform === candidate.value),
      ) ?? MENTORSHIP_SOCIAL_PLATFORMS[0];
    update([...current, { platform: platform.value, profile: "" }]);
  }

  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
      <legend className={cn("mb-2 p-0 text-sm font-medium", labelClassName)}>
        {MENTORSHIP_COPY.socialLinksLabel}
      </legend>
      <p className={cn("text-sm text-muted-foreground", hintClassName)}>
        {MENTORSHIP_COPY.socialLinksHint}
      </p>
      {rows.map((row, index) => {
        const url = mentorshipSocialUrl(row);
        const known = MENTORSHIP_SOCIAL_PLATFORMS.find(
          (candidate) => candidate.value === row.platform,
        );
        return (
          <div
            key={index}
            className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-2 sm:grid-cols-[180px_minmax(0,1fr)_auto]"
          >
            <FormField
              name={`${name}.${index}.platform`}
              render={({ field }) => (
                <FormItem className={itemClassName}>
                  <FormLabel className="sr-only">
                    {MENTORSHIP_COPY.socialPlatformLabel} {index + 1}
                  </FormLabel>
                  <div className="relative min-w-0">
                    {known ? (
                      <BrandIcon
                        brand={known.value}
                        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
                      />
                    ) : null}
                    <FormControl>
                      <select
                        {...field}
                        value={field.value ?? ""}
                        className={cn(
                          "w-full min-w-0 rounded-md border border-input pr-3 pl-9 ring-offset-background focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none",
                          controlClassName,
                        )}
                      >
                        {MENTORSHIP_SOCIAL_PLATFORMS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </FormControl>
                  </div>
                  <FormMessage />
                </FormItem>
              )}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-11 flex-none text-muted-foreground hover:text-destructive sm:order-last"
              aria-label={`${MENTORSHIP_COPY.removeSocial} ${index + 1}`}
              onClick={() =>
                update(
                  (getValues(name) as MentorshipSocialRow[]).filter(
                    (_, i) => i !== index,
                  ),
                  true,
                )
              }
            >
              <Trash2Icon className="size-4" aria-hidden />
            </Button>
            <FormField
              name={`${name}.${index}.profile`}
              render={({ field }) => (
                <FormItem
                  className={cn(itemClassName, "col-span-2 sm:col-span-1")}
                >
                  <FormLabel className="sr-only">
                    {MENTORSHIP_COPY.socialProfileLabel} {index + 1}
                  </FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      value={field.value ?? ""}
                      placeholder={MENTORSHIP_COPY.socialProfilePlaceholder}
                      inputMode="url"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      className={controlClassName}
                    />
                  </FormControl>
                  <FormMessage />
                  {url ? (
                    <TryLink
                      href={url}
                      label={`${MENTORSHIP_COPY.viewProfile}: ${url.replace(/^https?:\/\/(www\.)?/, "")}`}
                    />
                  ) : null}
                </FormItem>
              )}
            />
          </div>
        );
      })}
      {rows.length < MENTORSHIP_MAX_SOCIAL_LINKS ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          onClick={addRow}
        >
          <PlusIcon className="mr-1.5 size-4" aria-hidden />
          {MENTORSHIP_COPY.addSocial}
        </Button>
      ) : null}
    </fieldset>
  );
}

/** The country picker joined to the number, prefilled with Bolivia's +591. */
export function PhoneField({
  name,
  label,
  required,
}: {
  name: string;
  label: string;
  required?: boolean;
}) {
  return (
    <FormField
      name={name}
      render={({ field }) => (
        <FormItem className={itemClassName}>
          <FormLabel className={labelClassName}>{label}</FormLabel>
          <PhoneControl
            value={field.value ?? ""}
            onChange={field.onChange}
            onBlur={field.onBlur}
            required={required}
          />
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

function PhoneControl({
  value,
  onChange,
  onBlur,
  required,
}: {
  value: string;
  onChange: (value: string) => void;
  onBlur: () => void;
  required?: boolean;
}) {
  const { error, formItemId, formMessageId } = useFormField();
  return (
    // `text-base!`: the shared phone-input styles make the number inherit its
    // font size, which here is the form's 14px, and iOS zooms the page when
    // a focused field's text is under 16px.
    <div className="min-w-0 [&_.react-international-phone-country-selector-button]:h-11! [&_.react-international-phone-country-selector-button]:bg-card! [&_.react-international-phone-input]:h-11! [&_.react-international-phone-input]:min-w-0 [&_.react-international-phone-input]:flex-1 [&_.react-international-phone-input]:bg-card! [&_.react-international-phone-input]:text-base! [&_.react-international-phone-input-container]:flex">
      <InternationalPhoneInput
        className="phone-input"
        value={value}
        onChange={(phone) => onChange(phone)}
        forceDialCode
        defaultCountry="bo"
        preferredCountries={["bo", "ar", "br", "pe", "co", "us"]}
        inputProps={{
          id: formItemId,
          onBlur,
          autoComplete: "tel",
          "aria-invalid": Boolean(error),
          "aria-required": required || undefined,
          "aria-describedby": error ? formMessageId : undefined,
        }}
      />
    </div>
  );
}

/**
 * One required declaration of the last step. It is checked when the form is
 * sent, not on blur, and an unticked one shows its error right under it.
 */
export function CommitmentField({
  name,
  children,
  last,
}: {
  name: string;
  children: ReactNode;
  last?: boolean;
}) {
  return (
    <FormField
      name={name}
      render={({ field }) => (
        <FormItem
          className={cn(
            "flex items-start gap-3 py-4",
            !last && "border-b border-brand-border",
          )}
        >
          <div className="flex h-5 flex-none items-center">
            <FormControl>
              <Checkbox
                ref={field.ref}
                name={field.name}
                checked={field.value === true}
                onCheckedChange={(value) => field.onChange(value === true)}
                aria-required
                className="size-5"
              />
            </FormControl>
          </div>
          <div className="grid min-w-0 flex-1 gap-1">
            <FormLabel className="block cursor-pointer leading-5 font-normal break-words text-brand-neutral-strong">
              {children}
            </FormLabel>
            <FormMessage />
          </div>
        </FormItem>
      )}
    />
  );
}
