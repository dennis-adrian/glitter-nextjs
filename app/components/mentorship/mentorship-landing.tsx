import Image from "next/image";
import Link from "next/link";

import { CheckIcon, Grid3x3Icon, StoreIcon, UsersIcon } from "lucide-react";

import MentorshipApplyButton from "@/app/components/mentorship/mentorship-apply-button";
import { buttonVariants } from "@/app/components/ui/button";
import { mentorshipLandingContent } from "@/app/lib/mentorship/content";
import {
  MENTORSHIP_BASES_PATH,
  MENTORSHIP_COPY,
} from "@/app/lib/mentorship/definitions";
import type { MentorshipCallView } from "@/app/lib/mentorship/format";

/**
 * /apadrinamiento: what the program is, who it is for and how it works, with
 * the dated "Postular" button at the top and at the end. The copy comes from
 * `mentorshipLandingContent`; the round's dates from its row.
 */

const INCLUDES_ICONS = {
  tutoring: UsersIcon,
  space: StoreIcon,
  grids: Grid3x3Icon,
} as const;

const sectionClassName = "px-4 pt-14 sm:px-6 sm:pt-18";
const containerClassName = "mx-auto max-w-[1120px]";
const sectionTitleClassName =
  "font-display text-[32px] leading-9 font-extrabold break-words text-brand-ink sm:text-4xl sm:leading-10";
const cardClassName =
  "min-w-0 rounded-[20px] border border-brand-border bg-brand-card";

export default function MentorshipLanding({
  view,
}: {
  view: MentorshipCallView;
}) {
  const content = mentorshipLandingContent(view);
  const closed = view.state === "closed";

  return (
    <div className="bg-brand-elevated text-base leading-6 text-brand-neutral-strong">
      <section className="overflow-hidden bg-brand-lavender px-4 pt-10 pb-14 sm:px-6 sm:pt-14 sm:pb-18">
        <div
          className={`${containerClassName} flex flex-wrap items-center gap-10`}
        >
          <div className="flex min-w-0 flex-[999_1_480px] flex-col items-start gap-5">
            <h1 className="font-display text-[clamp(40px,6vw,64px)] leading-none font-extrabold tracking-[-1.5px] break-words text-brand-ink">
              {content.hero.title}
            </h1>
            <p className="max-w-[560px] text-lg leading-7 break-words">
              {content.hero.lead}
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <MentorshipApplyButton view={view} />
              <Link
                href={MENTORSHIP_BASES_PATH}
                className={buttonVariants({ variant: "outline", size: "lg" })}
              >
                {MENTORSHIP_COPY.readBases}
              </Link>
            </div>
          </div>
          <div className="relative mx-auto max-w-[520px] min-w-0 flex-[1_1_340px]">
            <div
              aria-hidden="true"
              className="absolute -top-[8%] -left-[4%] h-[104%] w-[96%] -rotate-6 rounded-[58%_42%_47%_53%/46%_55%_45%_54%] bg-primary-500"
            />
            <Image
              src="/img/mentorship/hero.png"
              alt={content.hero.imageAlt}
              width={1239}
              height={911}
              priority
              sizes="(min-width: 768px) 520px, 100vw"
              className="relative block h-auto w-full"
            />
          </div>
        </div>
      </section>

      <section className={sectionClassName}>
        <div className={`${containerClassName} flex flex-col gap-7`}>
          <h2 className={sectionTitleClassName}>{content.includes.title}</h2>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(260px,100%),1fr))] gap-5">
            {content.includes.items.map((item) => {
              const Icon = INCLUDES_ICONS[item.icon];
              return (
                <div
                  key={item.title}
                  className={`${cardClassName} flex flex-col gap-3 p-6 sm:p-7`}
                >
                  <Icon className="size-7 text-brand-primary" aria-hidden />
                  <h3 className="font-display text-[22px] leading-7 font-bold break-words text-brand-ink">
                    {item.title}
                  </h3>
                  <p className="break-words text-brand-neutral">{item.text}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className={sectionClassName}>
        <div
          className={`${containerClassName} flex flex-wrap gap-x-10 gap-y-6`}
        >
          <div className="min-w-0 flex-[1_1_300px]">
            <h2 className={sectionTitleClassName}>
              {content.eligibility.title}
            </h2>
          </div>
          <ul
            className={`${cardClassName} flex-[999_1_480px] divide-y divide-brand-border px-5 py-2 sm:px-7`}
          >
            {content.eligibility.items.map((item) => (
              <li key={item.lead} className="flex gap-3.5 py-[18px]">
                <CheckIcon
                  className="mt-px size-[22px] flex-none text-brand-primary"
                  strokeWidth={2.5}
                  aria-hidden
                />
                <div className="min-w-0 break-words">
                  <strong className="text-brand-ink">{item.lead}</strong>{" "}
                  {item.text}
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className={sectionClassName}>
        <div className={`${containerClassName} flex flex-col gap-7`}>
          <div className="flex max-w-[720px] flex-col gap-3">
            <h2 className={sectionTitleClassName}>{content.selection.title}</h2>
            <p className="break-words">{content.selection.lead}</p>
          </div>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(240px,100%),1fr))] gap-4">
            {content.selection.criteria.map((criterion) => (
              <div
                key={criterion.title}
                className={`${cardClassName} flex flex-col gap-2 p-6`}
              >
                <h3 className="font-display text-xl leading-[26px] font-bold break-words text-brand-ink">
                  {criterion.title}
                </h3>
                <p className="break-words text-brand-neutral">
                  {criterion.text}
                </p>
              </div>
            ))}
          </div>
          <p className="break-words text-brand-neutral">
            {content.selection.process}
          </p>
        </div>
      </section>

      <section className={sectionClassName}>
        <div className={`${containerClassName} flex flex-col gap-7`}>
          <h2 className={sectionTitleClassName}>{content.steps.title}</h2>
          <ol className="grid grid-cols-[repeat(auto-fit,minmax(min(190px,100%),1fr))] gap-4">
            {content.steps.items.map((step, index) => (
              <li
                key={step.title}
                className="flex min-w-0 flex-col gap-2 rounded-[20px] bg-brand-lavender p-6"
              >
                <span
                  aria-hidden="true"
                  className="font-display text-[32px] leading-8 font-extrabold text-brand-primary"
                >
                  {index + 1}
                </span>
                <strong className="break-words text-brand-ink">
                  {step.title}
                </strong>
                <span className="text-sm leading-5 break-words">
                  {step.text}
                </span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className={sectionClassName}>
        <div
          className={`${containerClassName} flex flex-wrap gap-x-10 gap-y-6`}
        >
          <div className="min-w-0 flex-[1_1_300px]">
            <h2 className={sectionTitleClassName}>{content.faq.title}</h2>
          </div>
          <div
            className={`${cardClassName} flex-[999_1_480px] divide-y divide-brand-border px-5 py-2 sm:px-7`}
          >
            {content.faq.items.map((item) => (
              <div
                key={item.question}
                className="flex flex-col gap-1 py-[18px]"
              >
                <h3 className="font-display text-lg leading-6 font-bold break-words text-brand-ink">
                  {item.question}
                </h3>
                <p className="break-words">{item.answer}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="px-4 py-14 sm:px-6 sm:py-18">
        <div
          className={`${containerClassName} flex flex-col items-center gap-4 rounded-[20px] bg-brand-deep px-6 py-12 text-center text-white sm:px-8`}
        >
          <h2 className="font-display text-[32px] leading-9 font-extrabold break-words sm:text-4xl sm:leading-10">
            {view.applyLabel}
          </h2>
          <p className="max-w-[520px] break-words text-[#e6dcff]">
            {closed ? content.closing.closedLead : content.closing.lead}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            {/* A closed round has nothing to apply to: only the bases stay. */}
            {closed ? null : (
              <MentorshipApplyButton view={view} variant="secondary" compact />
            )}
            <Link
              href={MENTORSHIP_BASES_PATH}
              className="inline-flex h-12 items-center justify-center rounded-full border-[1.5px] border-white px-6 text-base font-semibold whitespace-nowrap text-white ring-offset-brand-deep transition-colors hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:outline-none"
            >
              {MENTORSHIP_COPY.readBases}
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
