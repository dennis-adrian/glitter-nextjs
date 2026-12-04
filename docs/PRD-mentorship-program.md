# PRD: Programa de Apadrinamiento (mentorship program)

**Product:** Glitter
**Date:** 2026-12-04
**Status:** Planned. Phase 1 (public page and application form) is next.
**Source:** planning conversation between Andrea and Adrian, plus the decisions recorded in §2.

---

## 1. Summary

A program for illustrators who have never exhibited at a fair. Each selected person ("apadrinado/a") works with an experienced Glitter illustrator as their tutor for two to four months. The tutor teaches them, from zero, how to prepare for and run a stand: making merch, setting up, and so on. When the tutor considers them ready, Glitter gives them a space at the festival and their rejillas.

The website runs the public call ("convocatoria"): a short landing page, the full rules ("bases") with a downloadable copy, and an application form that needs no Glitter account. The admin side comes after: first a read-only view of applications, then review and the rest of the program.

---

## 2. Program rules (decided)

| Topic | Decision |
| --- | --- |
| Who can apply | Illustrators only, **for now** (the call says so). Other categories may follow; entrepreneurship has no single craft to teach. |
| Experience | Must never have exhibited at **any** fair, not just Glitter. Self-declared with a checkbox. |
| Age | 18 or older on the day they apply. No minors. |
| Location | Any city in Bolivia. Applicants commit to travelling to Santa Cruz de la Sierra **on their own** for the festival they're assigned. |
| Account | Not needed to apply. They leave their email and contact details. |
| Places this round | 2 mentees. |
| Tutor | An experienced Glitter illustrator, assigned by Glitter. |
| Duration and format | Two to four months, not fixed. Virtual meetings; the tutor sets their number, schedule and content. |
| What Glitter gives | One full space at the festival (never a half stand, so they don't learn to share a table) and their rejillas. Both are free. The rejillas (also called "cubos") are a **gift** they keep. |
| Space wording | The call says "un espacio", without a size or sector. |
| Space confirmation | The space is confirmed only when the tutor says the mentee is ready. |
| Removal | The program can drop a mentee who misses the tutor's sessions, doesn't complete assigned tasks, or fails the program in any other way. |
| Consequence of leaving | Anyone dropped, or who leaves, can't apply again and is banned from all Glitter events and activities, **unless** the exit was a mutual agreement. |
| Image and video | Consent is **required** to apply: the program includes a testimonial video. |
| Sponsors | Not mentioned in the call. If a brand or university sponsors a mentee's merch later, Glitter tells them during the program. |

---

## 3. Phases

| Phase | Scope | Who sees it |
| --- | --- | --- |
| **1** | Public landing page, bases page with a downloadable copy, application form, confirmation email. | Public, behind a feature flag until launch. |
| **2** | Admin: list, filter and read applications. Read-only; optional CSV export. | Admins. |
| **3** | Admin: review actions (status, notes), round setup page, emails on decisions. | Admins. |
| **4** | Mentorship: tutor assignment, progress, tutor-confirmed space (free), exits and bans, account linking, badge. | Admins, tutors, mentees. |

Phases 3 and 4 are outlined in §7 so the phase 1 data model leaves room for them. They'll get their own detailed plan later.

---

## 4. Phase 1: public call

### 4.1 Routes

All in Spanish, following `/voluntarios`:

| Route | Purpose |
| --- | --- |
| `/apadrinamiento` | Short landing page. |
| `/apadrinamiento/bases` | Full rules, with a "Descargar bases (PDF)" button. |
| `/apadrinamiento/postular` | Application form. Shows "Convocatoria cerrada" outside the round's dates. |

Don't use `/programs`: that's the paid talks and workshops module.

The routes are gated with a feature flag ("A whole route", `docs/ARCHITECTURE-feature-flags.md` §4), and so is the submit action ("Always gate the action").

### 4.2 Landing page (short)

The structure mirrors `app/(site)/(routes)/voluntarios/page.tsx`: hero, a few short sections, call to action.

1. **Hero.** "Programa de Apadrinamiento Glitter", one line on what it is, "2 cupos", the closing date, and a "Postular" button (or "Convocatoria cerrada").
2. **Qué incluye.** A tutor (an experienced Glitter illustrator) for two to four months; a space at the festival; your rejillas, as a gift.
3. **Quién puede postular.** Illustrators (for now), 18 or older, who have never exhibited. From anywhere in Bolivia, travelling to Santa Cruz on their own.
4. **Cómo funciona.** You apply → Glitter selects 2 people → virtual mentoring with your tutor → your tutor confirms your space → you exhibit at Glitter.
5. **Tu compromiso.** Attend your tutor's sessions and complete the tasks. If you're dropped or leave without an agreement, you can't apply again or take part in Glitter events. Stated plainly here, with the detail in the bases.
6. **Call to action.** "Postular", "Leer las bases", "Descargar bases (PDF)".

Also: metadata, canonical URL and an Open Graph image like `/voluntarios`. Once the flag is on, link the page from the links page and a marketing banner.

### 4.3 Bases page and downloadable copy

- The bases text lives in one content module (structured sections) with a version constant, e.g. `MENTORSHIP_TERMS_VERSION = "2026-12-v1"`. Every application stores the version the applicant accepted, as volunteers do with `VOLUNTEER_PRIVACY_NOTICE_VERSION`. Changing the text means bumping the version.
- `/apadrinamiento/bases` renders that module.
- The PDF is generated from the **same module**, so the page and the download can't disagree. Options are in §9, question 3.
- Don't reuse the festival terms editor (`app/lib/festival-terms/`) yet. It's hard-wired to one document slug (`festival-participant-terms`) and sits inside the reservation locks. An admin-editable version can come later if the bases change often.

The section outline is in §8.

### 4.4 Application form

A three-step form on mobile, like `volunteer-application-wizard.tsx`, with the in-progress answers saved on the device (`app/lib/volunteers/draft.ts` pattern).

**Step 1: Sobre vos**

| Field | Rules |
| --- | --- |
| Nombre completo | Required. |
| Email | Required. Trimmed and lowercased. One application per email per round. |
| Celular (WhatsApp) | Required. Validated with the existing phone validator. |
| Fecha de nacimiento | Required. 18 or older on the submission date (La Paz calendar). |
| Departamento | Required. One of `stateOptions` (`app/lib/utils.ts:211`). |
| Ciudad | Required, free text. |
| Carnet de identidad | **Pending decision** (§9, question 1). |

**Step 2: Tu trabajo**

| Field | Rules |
| --- | --- |
| Portafolio | Required link: Instagram, Behance, Drive, etc. |
| Redes | Optional extra links. |
| Contanos qué dibujás | Required, up to 500 characters. Style, themes, technique. |
| ¿Qué te gustaría vender? | Optional, up to 500 characters. Stickers, prints, pins, etc. |
| ¿Por qué querés participar? | Required, up to 800 characters. |
| Disponibilidad para reuniones virtuales | Optional, up to 300 characters. |
| ¿Cómo te enteraste? | Required. Instagram, TikTok, amigos, universidad, otro. |

**Step 3: Compromisos.** All checkboxes are required.

- "Nunca ferié en ninguna feria" (the self-declaration).
- "Me comprometo a viajar por mi cuenta a Santa Cruz de la Sierra para el festival que me asignen".
- "Autorizo el uso de mi imagen en fotos y videos del programa y del festival".
- "Leí y acepto las bases" (links to `/apadrinamiento/bases`; records the bases version).
- Data processing consent (records the privacy note version).

**After submitting:** a "Postulación recibida" screen, plus a confirmation email (pattern: `app/lib/volunteers/email.ts`).

### 4.5 Submit action

Mirror `app/lib/volunteers/actions.ts`:

- Rate limit per network address and a honeypot field.
- Re-check everything on the server: the round is open, the feature flag is on, and the Zod schema passes (age, required consents, lengths).
- One application per email per round. A duplicate gets the same "received" answer and no email, so the form never reveals that an address has already applied.
- Store the bases version, privacy note version and `consented_at`.
- Send the email after the response (`after()`).

### 4.6 Data model (phase 1)

**`mentorship_calls`**, one row per round:

| Column | Notes |
| --- | --- |
| `id` | serial |
| `title` | e.g. "Programa de Apadrinamiento 2027". |
| `places` | int, > 0. 2 this round. |
| `applications_open_at`, `applications_close_at` | timestamp; close > open. |
| `target_festival_id` | Nullable FK to `festivals`. Null until the festival is set; the page then says "el próximo festival Glitter". |
| `terms_version` | The bases version for this round. |
| `created_at`, `updated_at` | |

The public page shows the round that is open, or else the most recent one, as volunteers do. Until phase 3 adds a setup page, the first round is inserted with a one-off script.

**`mentorship_applications`:**

| Column | Notes |
| --- | --- |
| `id` | serial |
| `call_id` | FK to `mentorship_calls`, cascade. |
| `full_name`, `email`, `phone`, `birthdate` | `email` normalized (check constraint); unique `(call_id, email)`. |
| `department`, `city` | |
| `portfolio_url`, `social_links text[]` | |
| `art_description`, `product_ideas`, `motivation`, `availability` | Length checks in the database as well as Zod. |
| `referral_source` | Its own enum, not the volunteer one. |
| `terms_version`, `privacy_notice_version`, `consented_at` | `consented_at` covers every required declaration in step 3. |
| `status` | Enum `mentorship_application_status`: `pending`, `shortlisted`, `accepted`, `rejected`, `waitlist`. Phase 1 only writes `pending`. |
| `created_at`, `updated_at` | |

Indexes on `(call_id, status)` and `(call_id, created_at)`. Phase 3 adds `reviewed_by_user_id`, `reviewed_at` and a notes table, as volunteers have.

### 4.7 Phase 1 tests

- Unit tests for the schema: age boundary (the day before and the day of the 18th birthday), each required consent, field lengths, department values.
- An integration test for the submit action (pattern: `app/lib/volunteers/actions.integration.test.ts`): closed round, flag off, duplicate email, honeypot, stored versions.
- Check every page at phone width (320–430px) per `AGENTS.md`. Long names, emails and links must wrap.

---

## 5. Phase 2: admin view and filter (read-only)

| Route | Content |
| --- | --- |
| `/dashboard/apadrinamiento` | The rounds, newest first, with application counts. A round isn't tied to one festival, so this sits at the top level of the dashboard. |
| `/dashboard/apadrinamiento/[callId]` | Applications. Count per status; filter by status, department and referral source; search by name or email; sort by date. Cards on phones, a table on desktop inside `overflow-x-auto`. |
| `/dashboard/apadrinamiento/[callId]/[applicationId]` | Every answer, age at application, a portfolio link that opens in a new tab, and the accepted versions. |
| `…/[callId]/export` | Optional CSV, like `app/lib/volunteers/admin-export.ts`. |

Access: the dashboard already lets in `admin` and `festival_admin` (`app/(site)/dashboard/layout.tsx:23`). Applications hold birthdates and phone numbers, so decide whether `festival_admin` should see them (§9, question 4).

---

## 6. Reuse map

| Need | Existing code |
| --- | --- |
| Landing, form, action, email, draft, admin list | `app/(site)/(routes)/voluntarios/`, `app/components/volunteers/`, `app/lib/volunteers/` |
| Departments | `stateOptions`, `app/lib/utils.ts:211` |
| Rate limit | `app/lib/rate-limit.ts` |
| Feature flags | `docs/ARCHITECTURE-feature-flags.md` |
| Free space (phase 4) | `createAdminReservation` charges full price (`app/lib/reservations/admin-actions.ts:366`). Build the grant planned in `docs/IMPLEMENTATION-finanzas.md:1362` (P2) so a Bs 0 invoice goes through the existing `zero_value_entitlement` settlement. |
| Bans (phase 4) | `users.status = banned`, `sanctions`, `infractions` for account holders. |
| Badge (phase 4) | `badges`, `user_badges` |

---

## 7. Later phases (outline)

### Phase 3: review

- Change status (shortlist, accept, reject, waitlist), with who and when.
- Internal notes, one row per note (`volunteer_application_notes` pattern).
- A round setup page: dates, places, target festival, bases version.
- Emails when accepted or rejected.
- Flag an application whose email matches someone who left a previous round without a mutual agreement (see phase 4).

### Phase 4: the mentorship

- **`mentorships`** table, created from an accepted application: mentee, tutor (a `users` row), start date, planned end (two to four months), status, readiness confirmation (who and when), reservation id once the space is given.
- **Account.** A stand reservation belongs to a user, so an accepted mentee creates a Glitter account with the same email when accepted. Link it to the application.
- **Tutor confirms readiness**, then an admin assigns the free space through the stand grant (§6). Rejillas are a gift, so they're only a note, not a store order.
- **Exits.** Record the kind of exit: `completed`, `dropped` (by the program: missed sessions, tasks not done, failed), `withdrew`, or `mutual_agreement`. Plus a reason, who and when. A `dropped` or `withdrew` exit:
  - blocks future applications (matched by email, and by ID number if collected), and
  - bans them from Glitter events and activities: an account-level ban or sanction if they have an account, and a check against the same identity for volunteer applications and participant sign-up if they don't.
- **Badge.** "Apadrinado/a Glitter" on the public profile once they exhibit.
- **Possibly later:** a tutor view of their mentee, tracking sponsor contributions, other categories.

---

## 8. Bases outline (Spanish, to be written in full)

1. **Objetivo del programa.**
2. **Quién puede postular.** Ilustradores/as (por ahora), mayores de 18 años, que nunca hayan feriado en ninguna feria, de cualquier ciudad de Bolivia.
3. **Qué incluye.** Tutoría de 2 a 4 meses con un/a ilustrador/a de Glitter; un espacio en el festival; rejillas (cubos) de regalo.
4. **Qué no incluye.** Traslados y estadía en Santa Cruz de la Sierra, viáticos, producción de merch y materiales. Each one should be stated explicitly.
5. **Modalidad y duración.** Reuniones virtuales; cantidad, horarios y contenido los define el/la tutor/a.
6. **Postulación y selección.** Fechas, 2 cupos, criterios, la decisión de Glitter es final, la comunicación es por email.
7. **Compromisos del/la participante.** Asistir a las sesiones, completar las tareas, viajar por su cuenta a Santa Cruz, feriar en el festival asignado, participar del video testimonial.
8. **Confirmación del espacio.** El espacio se confirma cuando el/la tutor/a considera que la persona está lista. Sin medidas ni sector garantizados.
9. **Baja del programa.** Causales (no asistir a sesiones, no completar tareas, incumplir el programa). Consecuencias: no puede volver a postular y queda vetado/a de eventos y actividades de Glitter, salvo baja por mutuo acuerdo.
10. **Uso de imagen.** Autorización obligatoria para fotos y videos del programa y del festival.
11. **Datos personales.** Qué se guarda, para qué y por cuánto tiempo.
12. **Casos no previstos y modificaciones.**

Clauses 9 and 10 carry real consequences, so the team should review their final wording before publishing.

---

## 9. Open questions

1. **Ban enforcement.** Without accounts, an email is the only identity, and it's easy to change. Collect the **carnet de identidad** so the ban actually holds? It's more sensitive data to store and protect.
2. **Not ready in time.** If the tutor hasn't confirmed readiness before the festival, is that a drop (with the ban), or does the mentee move to the next festival?
3. **PDF.** Recommended: generate it from the same content as the bases page. That needs a PDF library; none is installed today. Cheaper alternative: the team designs a PDF (Word, Canva) and it's uploaded, but then the page text and the PDF can drift apart, and the stored version has to match both.
4. **Who sees applications.** Admins only, or `festival_admin` too?
5. **Round inputs.** Opening and closing dates for this round, and the target festival if it's known.
