"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { type Resolver, useForm } from "react-hook-form";

import { AlertCircleIcon, ArrowLeftIcon, CheckIcon, XIcon } from "lucide-react";

import {
  AboutYouStep,
  CommitmentsStep,
  type MentorshipFormValues,
  WorkStep,
} from "@/app/components/mentorship/mentorship-application-steps";
import MentorshipFormShell, {
  MentorshipFormLogo,
  mentorshipScreenTitleClassName,
} from "@/app/components/mentorship/mentorship-form-shell";
import MentorshipStateCard from "@/app/components/mentorship/mentorship-state-card";
import { Button, buttonVariants } from "@/app/components/ui/button";
import { Form } from "@/app/components/ui/form";
import { Progress } from "@/app/components/ui/progress";
import { submitMentorshipApplication } from "@/app/lib/mentorship/actions";
import { cn } from "@/app/lib/utils";
import {
  MENTORSHIP_BASES_SUMMARY_LEAD,
  MENTORSHIP_BASES_SUMMARY_TITLE,
  MENTORSHIP_PRIVACY_NOTICE_VERSION,
  MENTORSHIP_TERMS_VERSION,
  type MentorshipBasesSummaryPoint,
} from "@/app/lib/mentorship/content";
import {
  MENTORSHIP_BASES_FROM_FORM_PATH,
  MENTORSHIP_BASES_PATH,
  MENTORSHIP_BASES_PDF_PATH,
  MENTORSHIP_COPY,
  MENTORSHIP_PATH,
  MENTORSHIP_STEPS,
} from "@/app/lib/mentorship/definitions";
import {
  browserSessionStorage,
  clearMentorshipDraft,
  readMentorshipDraft,
  writeMentorshipDraft,
} from "@/app/lib/mentorship/draft";
import {
  mentorshipCallState,
  mentorshipToday,
} from "@/app/lib/mentorship/format";
import {
  buildMentorshipApplicationSchema,
  buildMentorshipSectionSchema,
  isMentorshipAgeEligible,
  type MentorshipApplicationValues,
} from "@/app/lib/mentorship/schema";

export type MentorshipApplicationWizardProps = {
  callId: number;
  applicationsOpenAt: Date;
  applicationsCloseAt: Date;
  /** "20 de diciembre de 2026". */
  closesOn: string;
  /** "8 de enero de 2027". */
  resultsOn: string;
  /** "Antes de empezar": the bases in five points, for this round. */
  summary: MentorshipBasesSummaryPoint[];
};

const DEFAULT_VALUES: MentorshipFormValues = {
  fullName: "",
  artistName: "",
  email: "",
  phone: "",
  birthdate: "",
  department: "",
  city: "",
  portfolioUrl: "",
  socialLinks: [],
  artDescription: "",
  productIdeas: "",
  motivation: "",
  salesExperience: "",
  weeklyHours: "",
  merchBudget: "",
  referralSource: "",
  neverExhibited: false,
  travelCommitment: false,
  authorshipDeclaration: false,
  sessionsCommitment: false,
  imageConsent: false,
  dataConsent: false,
  termsAccepted: false,
  website: "",
};

const LAST_STEP = MENTORSHIP_STEPS.length - 1;

/**
 * "intro" is "Antes de empezar", which every "Postular" button lands on;
 * "underage" interrupts the first step for someone under 18.
 */
type Screen = "intro" | "form" | "underage" | "received";

const subscribeNever = () => () => {};

/**
 * /apadrinamiento/postular: the bases in five points, then the application
 * in three steps over one form.
 *
 * Each step validates only its own schema section when it is sent; the full
 * schema runs on the last send, as on the server. Answers live in one
 * react-hook-form instance, so going back loses nothing, and in
 * sessionStorage, so a reload does not either.
 *
 * The draft lives in sessionStorage, which the server cannot read. The server
 * and the first client render show "Antes de empezar"; once hydrated, the
 * wizard mounts again and resumes whatever draft the tab holds.
 */
export default function MentorshipApplicationWizard(
  props: MentorshipApplicationWizardProps,
) {
  const hydrated = useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
  return hydrated ? (
    // Keyed by round: another round mounts a fresh form with its own draft.
    <Wizard key={`client-${props.callId}`} {...props} restoreDraft />
  ) : (
    <Wizard key={`server-${props.callId}`} {...props} restoreDraft={false} />
  );
}

function Wizard({
  restoreDraft,
  callId,
  applicationsOpenAt,
  applicationsCloseAt,
  closesOn,
  resultsOn,
  summary,
}: MentorshipApplicationWizardProps & { restoreDraft: boolean }) {
  const router = useRouter();
  const [initialDraft] = useState(() =>
    restoreDraft ? readMentorshipDraft(browserSessionStorage(), callId) : null,
  );
  // A stored draft means the person already went past "Antes de empezar".
  const [screen, setScreen] = useState<Screen>(initialDraft ? "form" : "intro");
  const [step, setStep] = useState(initialDraft?.step ?? 0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [stepError, setStepError] = useState<string | null>(null);
  const stepRef = useRef(initialDraft?.step ?? 0);
  const fullValidationRef = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  /**
   * The schema's context as of now. La Paz's date is read at every check,
   * not once per mount: a form left open past midnight counts the age on the
   * day it is sent, as the server does.
   */
  const contextNow = useCallback(
    () => ({
      today: mentorshipToday(),
      applicationsOpenAt,
      applicationsCloseAt,
    }),
    [applicationsOpenAt, applicationsCloseAt],
  );
  /** For the date picker's upper bound only; checks read the date afresh. */
  const [today] = useState(() => mentorshipToday());

  /** Which step owns each field, to send a failed full check to its step. */
  const fieldSteps = useMemo(() => {
    const map = new Map<string, number>();
    MENTORSHIP_STEPS.forEach((definition, index) => {
      const shape = buildMentorshipSectionSchema(
        contextNow(),
        definition.section,
      ).shape as Record<string, unknown>;
      for (const field of Object.keys(shape)) map.set(field, index);
    });
    return map;
  }, [contextNow]);

  const resolver = useMemo<Resolver<MentorshipFormValues>>(
    () =>
      // The schemas transform (links, defaults), so their output type differs
      // from the raw values the steps hold; the submit handler reads the full
      // schema's output.
      ((values, resolverContext, options) => {
        const context = contextNow();
        const schema = fullValidationRef.current
          ? buildMentorshipApplicationSchema(context)
          : buildMentorshipSectionSchema(
              context,
              MENTORSHIP_STEPS[stepRef.current]!.section,
            );
        return zodResolver(schema as never)(
          values as never,
          resolverContext,
          options as never,
        );
      }) as Resolver<MentorshipFormValues>,
    [contextNow],
  );

  const form = useForm<MentorshipFormValues>({
    resolver,
    // Checked when a step is sent, never on blur. Once a step has been sent
    // with something missing, each error clears as its field is corrected:
    // an error that only cleared on blur would move the page under the
    // pointer just as "Continuar" is pressed, and the press would miss.
    mode: "onSubmit",
    reValidateMode: "onChange",
    defaultValues: { ...DEFAULT_VALUES, ...initialDraft?.values },
  });

  // Keep the draft up to date (restored above, before the first render).
  useEffect(() => {
    if (!restoreDraft) return;
    const storage = browserSessionStorage();
    return form.subscribe({
      formState: { values: true },
      callback: ({ values }) =>
        writeMentorshipDraft(storage, callId, {
          step: stepRef.current,
          values: values as Record<string, unknown>,
        }),
    });
  }, [form, callId, restoreDraft]);

  /**
   * The bases open in this tab and lead back here, where the draft brings
   * the answers back. Where the draft cannot be kept (storage blocked or
   * full), they open in a new tab instead, so the answers stay on screen.
   */
  function handleOpenBases(event: React.MouseEvent<HTMLAnchorElement>) {
    const values = form.getValues();
    const answered =
      screen === "form" ||
      JSON.stringify(values) !== JSON.stringify(DEFAULT_VALUES);
    if (!answered) return;
    const saved = writeMentorshipDraft(browserSessionStorage(), callId, {
      step: stepRef.current,
      values: values as Record<string, unknown>,
    });
    if (saved) return;
    event.preventDefault();
    // The plain page: its way back to the form would land on an empty one.
    window.open(MENTORSHIP_BASES_PATH, "_blank", "noopener");
  }

  /** Top of the page, with the new screen's title focused for screen readers. */
  const showFromTop = useCallback(() => {
    if (typeof window === "undefined") return;
    window.scrollTo({ top: 0 });
    requestAnimationFrame(() =>
      rootRef.current
        ?.querySelector<HTMLElement>("[data-mentorship-focus]")
        ?.focus(),
    );
  }, []);

  const goToStep = useCallback(
    (next: number) => {
      const clamped = Math.min(Math.max(next, 0), LAST_STEP);
      // A new step starts unsent: nothing is flagged while it is first typed.
      form.reset(undefined, { keepValues: true });
      stepRef.current = clamped;
      setStep(clamped);
      setScreen("form");
      setStepError(null);
      writeMentorshipDraft(browserSessionStorage(), callId, {
        step: clamped,
        values: form.getValues() as Record<string, unknown>,
      });
      showFromTop();
    },
    [callId, form, showFromTop],
  );

  function focusFirstError() {
    requestAnimationFrame(() => {
      const invalid = formRef.current?.querySelector<HTMLElement>(
        '[aria-invalid="true"]',
      );
      invalid?.scrollIntoView?.({ block: "center" });
      invalid?.focus();
    });
  }

  /** Sends the current step: its own section of the schema only. */
  async function validateStep(): Promise<boolean> {
    let valid = false;
    await form.handleSubmit(
      () => {
        valid = true;
      },
      () => {},
    )();
    return valid;
  }

  async function handleContinue() {
    const valid = await validateStep();
    if (!valid) {
      setStepError(MENTORSHIP_COPY.reviewFields);
      focusFirstError();
      return;
    }
    // Under 18: a screen of its own, not an error on the date.
    if (
      step === 0 &&
      !isMentorshipAgeEligible(form.getValues("birthdate"), mentorshipToday())
    ) {
      setStepError(null);
      setScreen("underage");
      showFromTop();
      return;
    }
    goToStep(step + 1);
  }

  /** The round closed: the page, read again, says so instead of the form. */
  function showClosed() {
    clearMentorshipDraft(browserSessionStorage(), callId);
    router.refresh();
  }

  async function handleSubmit() {
    // Past the deadline with the form still open: the same way out as when
    // the server finds the round closed, not a "not open" error on the step.
    if (
      mentorshipCallState({ applicationsOpenAt, applicationsCloseAt }) ===
      "closed"
    ) {
      showClosed();
      return;
    }
    fullValidationRef.current = true;
    let parsed: MentorshipApplicationValues | null = null;
    // The fields that failed, from this run: formState is a render snapshot.
    let invalidFields: string[] = [];
    let rootError: string | null = null;
    try {
      await form.handleSubmit(
        (values) => {
          parsed = values as unknown as MentorshipApplicationValues;
        },
        (errors) => {
          invalidFields = Object.keys(errors);
          rootError = errors.root?.message ?? null;
        },
      )();
    } finally {
      fullValidationRef.current = false;
    }

    if (!parsed) {
      // Something on an earlier step no longer passes: go back to it.
      const firstInvalid = invalidFields
        .map((field) => fieldSteps.get(field))
        .filter((index): index is number => index !== undefined)
        .sort((a, b) => a - b)[0];
      if (firstInvalid !== undefined && firstInvalid !== step) {
        goToStep(firstInvalid);
        await validateStep();
      }
      // A missing declaration says so on its own checkbox; the banner is for
      // what has no field of its own, or sits on another step.
      const onlyThisStep = firstInvalid === undefined || firstInvalid === step;
      setStepError(
        rootError ??
          (onlyThisStep && step === LAST_STEP
            ? null
            : MENTORSHIP_COPY.reviewFields),
      );
      focusFirstError();
      return;
    }

    setIsSubmitting(true);
    setStepError(null);
    try {
      // The raw input, not `parsed`: the server parses it with the same
      // schema, and the parsed output would not parse again.
      // With them go the versions of the bases and the data note this form
      // showed, which the server refuses if they are no longer current.
      const result = await submitMentorshipApplication(callId, {
        ...form.getValues(),
        termsVersion: MENTORSHIP_TERMS_VERSION,
        privacyNoticeVersion: MENTORSHIP_PRIVACY_NOTICE_VERSION,
      });
      if (result.success) {
        clearMentorshipDraft(browserSessionStorage(), callId);
        setScreen("received");
        showFromTop();
        return;
      }
      if (result.closed) {
        // It closed while the request was on its way.
        showClosed();
        return;
      }
      setStepError(result.message);
      window.scrollTo({ top: 0 });
    } catch (error) {
      console.error(error);
      setStepError(MENTORSHIP_COPY.genericError);
      window.scrollTo({ top: 0 });
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleFormSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (isSubmitting) return;
    if (step === LAST_STEP) void handleSubmit();
    else void handleContinue();
  }

  if (screen === "received") {
    return (
      <MentorshipFormShell>
        <div ref={rootRef}>
          <MentorshipStateCard
            status
            title={MENTORSHIP_COPY.receivedTitle}
            icon={
              <div className="flex size-14 items-center justify-center rounded-full bg-brand-lavender text-brand-primary">
                <CheckIcon className="size-7" strokeWidth={2.5} aria-hidden />
              </div>
            }
            actions={
              <>
                <Link
                  href={MENTORSHIP_PATH}
                  className={buttonVariants({ variant: "cta", size: "lg" })}
                >
                  {MENTORSHIP_COPY.backToProgram}
                </Link>
                <a
                  href={MENTORSHIP_BASES_PDF_PATH}
                  download
                  className={buttonVariants({ variant: "outline", size: "lg" })}
                >
                  {MENTORSHIP_COPY.downloadBases}
                </a>
              </>
            }
          >
            <p>{MENTORSHIP_COPY.receivedEmail}</p>
            <p>
              La convocatoria cierra el {closesOn}. Después revisamos todas las
              postulaciones y el {resultsOn} te avisamos el resultado por
              correo, quedes o no.
            </p>
          </MentorshipStateCard>
        </div>
      </MentorshipFormShell>
    );
  }

  if (screen === "underage") {
    return (
      <MentorshipFormShell>
        <div ref={rootRef}>
          <MentorshipStateCard
            status
            title={MENTORSHIP_COPY.underageTitle}
            actions={
              <>
                <Link
                  href={MENTORSHIP_PATH}
                  className={buttonVariants({ variant: "cta", size: "lg" })}
                >
                  {MENTORSHIP_COPY.backToProgram}
                </Link>
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  onClick={() => {
                    setScreen("form");
                    requestAnimationFrame(() => form.setFocus("birthdate"));
                  }}
                >
                  {MENTORSHIP_COPY.fixBirthdate}
                </Button>
              </>
            }
          >
            <p>{MENTORSHIP_COPY.underageMessage}</p>
            <p>{MENTORSHIP_COPY.underageFollowUp}</p>
          </MentorshipStateCard>
        </div>
      </MentorshipFormShell>
    );
  }

  const onIntro = screen === "intro";
  const stepLabel = `Paso ${step + 1} de ${MENTORSHIP_STEPS.length}`;
  const iconButtonClassName = buttonVariants({
    variant: "ghost",
    size: "icon",
    className: "size-11",
  });

  /** One step back: the previous step, or "Antes de empezar" from the first. */
  function goBack() {
    if (step > 0) {
      goToStep(step - 1);
      return;
    }
    setStepError(null);
    setScreen("intro");
    showFromTop();
  }

  // The form's own navigation, as on the volunteer form: there is no site
  // header on this page.
  const header = (
    <>
      {/* Phone: back, step count, exit, progress. */}
      <header className="sticky top-0 z-30 flex flex-col gap-2 border-b border-brand-border bg-brand-lavender px-3 pt-2 pb-3 md:hidden">
        <div className="flex items-center justify-between gap-2">
          {onIntro ? (
            <Link
              href={MENTORSHIP_PATH}
              aria-label="Volver al Programa de Apadrinamiento"
              className={iconButtonClassName}
            >
              <ArrowLeftIcon className="size-5" aria-hidden />
            </Link>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-11"
              aria-label={
                step > 0
                  ? `Volver al paso ${step}`
                  : `Volver a ${MENTORSHIP_BASES_SUMMARY_TITLE}`
              }
              disabled={isSubmitting}
              onClick={goBack}
            >
              <ArrowLeftIcon className="size-5" aria-hidden />
            </Button>
          )}
          {onIntro ? null : (
            <span className="text-sm leading-5 font-semibold text-brand-neutral-strong">
              {stepLabel}
            </span>
          )}
          <Link
            href={MENTORSHIP_PATH}
            aria-label="Salir del formulario"
            className={iconButtonClassName}
          >
            <XIcon className="size-5" aria-hidden />
          </Link>
        </div>
        {onIntro ? null : (
          <div
            role="progressbar"
            aria-label="Avance del formulario"
            aria-valuemin={1}
            aria-valuemax={MENTORSHIP_STEPS.length}
            aria-valuenow={step + 1}
            aria-valuetext={`${stepLabel}: ${MENTORSHIP_STEPS[step]!.title}`}
            className="grid grid-cols-3 gap-1.5 px-2"
          >
            {MENTORSHIP_STEPS.map((definition, index) => (
              <span
                key={definition.section}
                className={cn(
                  "h-1.5 rounded-full",
                  index <= step ? "bg-brand-primary" : "bg-brand-card",
                )}
              />
            ))}
          </div>
        )}
      </header>

      {/* Desktop: logo and exit. */}
      <header className="hidden px-6 py-4 md:block">
        <div className="mx-auto flex max-w-[1120px] items-center justify-between gap-4">
          <MentorshipFormLogo />
          <Link
            href={MENTORSHIP_PATH}
            className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-brand-primary hover:underline"
          >
            <XIcon className="size-4" aria-hidden />
            Salir del formulario
          </Link>
        </div>
      </header>
    </>
  );

  // On a phone the primary action stays at the bottom of the screen.
  const phoneActionBarClassName =
    "fixed inset-x-0 bottom-app-chrome z-30 border-t border-brand-border bg-brand-lavender px-5 pt-3 pb-[max(20px,var(--app-bottom-safe-area,env(safe-area-inset-bottom)))] md:hidden";

  if (screen === "intro") {
    return (
      <MentorshipFormShell header={header}>
        <div ref={rootRef} className="flex flex-col gap-5 pb-24 md:pb-0">
          <div className="flex flex-col gap-2.5">
            <h1
              tabIndex={-1}
              data-mentorship-focus
              className={mentorshipScreenTitleClassName}
            >
              {MENTORSHIP_BASES_SUMMARY_TITLE}
            </h1>
            <p className="break-words">{MENTORSHIP_BASES_SUMMARY_LEAD}</p>
          </div>

          <div className="flex flex-col rounded-[20px] border border-brand-border bg-brand-card px-5 pt-1.5 pb-5">
            <dl>
              {summary.map((point) => (
                <div
                  key={point.title}
                  className="flex flex-col gap-0.5 border-b border-brand-border py-3.5 break-words"
                >
                  <dt className="font-bold text-brand-ink">{point.title}</dt>
                  <dd>{point.text}</dd>
                </div>
              ))}
            </dl>
            <div className="flex flex-wrap gap-3 pt-4">
              <Link
                href={MENTORSHIP_BASES_FROM_FORM_PATH}
                onClick={handleOpenBases}
                className={buttonVariants({ variant: "outline" })}
              >
                {MENTORSHIP_COPY.readFullBases}
              </Link>
              <a
                href={MENTORSHIP_BASES_PDF_PATH}
                download
                className={buttonVariants({ variant: "ghost" })}
              >
                {MENTORSHIP_COPY.downloadBases}
              </a>
            </div>
          </div>

          {/* Desktop actions. */}
          <div className="hidden flex-wrap items-center justify-between gap-3 md:flex">
            <Link
              href={MENTORSHIP_PATH}
              className={buttonVariants({ variant: "ghost" })}
            >
              {MENTORSHIP_COPY.back}
            </Link>
            <Button
              type="button"
              variant="cta"
              size="lg"
              onClick={() => goToStep(0)}
            >
              {MENTORSHIP_COPY.start}
            </Button>
          </div>
          <div className={phoneActionBarClassName}>
            <Button
              type="button"
              variant="cta"
              size="lg"
              className="w-full"
              onClick={() => goToStep(0)}
            >
              {MENTORSHIP_COPY.start}
            </Button>
          </div>
        </div>
      </MentorshipFormShell>
    );
  }

  const current = MENTORSHIP_STEPS[step]!;
  const isLast = step === LAST_STEP;
  const primaryLabel = isSubmitting
    ? MENTORSHIP_COPY.submitting
    : isLast
      ? MENTORSHIP_COPY.submit
      : MENTORSHIP_COPY.next;

  return (
    <MentorshipFormShell header={header}>
      <div ref={rootRef}>
        <Form {...form}>
          <form
            ref={formRef}
            noValidate
            aria-labelledby="mentorship-step-title"
            onSubmit={handleFormSubmit}
            className="flex flex-col gap-5 pb-24 md:pb-0"
          >
            <div className="flex flex-col gap-2.5">
              <h1
                id="mentorship-step-title"
                tabIndex={-1}
                data-mentorship-focus
                className={mentorshipScreenTitleClassName}
              >
                {current.title}
              </h1>
              {/* On a phone the bar at the top shows the step and the progress. */}
              <Progress
                value={((step + 1) / MENTORSHIP_STEPS.length) * 100}
                aria-label={stepLabel}
                className="hidden bg-brand-card md:block"
                indicatorClassName="bg-brand-primary"
              />
              <span className="hidden font-semibold text-brand-ink md:inline">
                {stepLabel}
              </span>
              <p className="break-words">{current.lead}</p>
            </div>

            {stepError ? (
              <p
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-brand-card px-4 py-3 font-medium break-words text-destructive"
              >
                <AlertCircleIcon
                  className="mt-0.5 size-4 flex-none"
                  aria-hidden
                />
                <span className="min-w-0">{stepError}</span>
              </p>
            ) : null}

            {step === 0 ? <AboutYouStep today={today} /> : null}
            {step === 1 ? <WorkStep /> : null}
            {step === 2 ? (
              <CommitmentsStep onOpenBases={handleOpenBases} />
            ) : null}

            {/* Honeypot: hidden from people and assistive tech; bots fill it. */}
            <div
              aria-hidden="true"
              className="absolute -left-[9999px] h-0 overflow-hidden"
            >
              <label>
                Sitio web
                <input
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  {...form.register("website")}
                />
              </label>
            </div>

            {/* Desktop actions. */}
            <div className="hidden flex-wrap items-center justify-between gap-3 md:flex">
              <Button
                type="button"
                variant="ghost"
                disabled={isSubmitting}
                onClick={goBack}
              >
                {MENTORSHIP_COPY.back}
              </Button>
              {/* Never disabled for a missing answer: sending is what shows
                which field or checkbox is missing. */}
              <Button
                type="submit"
                variant="cta"
                size="lg"
                wrap
                disabled={isSubmitting}
              >
                {primaryLabel}
              </Button>
            </div>
            {isLast ? (
              <p className="text-center break-words">
                Convocatoria abierta hasta el {closesOn}.
              </p>
            ) : null}

            <div className={phoneActionBarClassName}>
              <Button
                type="submit"
                variant="cta"
                size="lg"
                wrap
                className="w-full"
                disabled={isSubmitting}
              >
                {primaryLabel}
              </Button>
            </div>
          </form>
        </Form>
      </div>
    </MentorshipFormShell>
  );
}
