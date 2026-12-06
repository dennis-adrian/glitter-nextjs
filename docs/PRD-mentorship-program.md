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
| Who can apply | Illustrators who already have a solid base in illustration. Glitter is not a drawing school: the program teaches them to exhibit, not to draw. Illustrators only, **for now** (the call says so). Other categories may follow; entrepreneurship has no single craft to teach. |
| Experience | Must never have exhibited at **any** fair, not just Glitter. Self-declared with a checkbox. |
| Age | 18 or older on the day they apply. No minors. |
| Location | Any city in Bolivia. Applicants commit to travelling to Santa Cruz de la Sierra **on their own** for the festival they're assigned. |
| Account | Not needed to apply. They leave their email and contact details. |
| Places this round | 1 mentee. |
| Tutor | An experienced Glitter illustrator, assigned by Glitter. |
| Duration and format | Two to four months, not fixed. Meetings can be virtual or in person; the tutor sets their format, number, schedule and content. |
| What Glitter gives | One full space at the festival (never a half stand, so they don't learn to share a table) and their rejillas. Both are free. The rejillas (also called "cubos") are a **gift** they keep. |
| Space wording | The call says "un espacio", without a size or sector. |
| Space confirmation | The space is confirmed only when the tutor says the mentee is ready. |
| Removal | The program can drop a mentee who breaks the rules: misses the tutor's sessions, doesn't complete assigned tasks, or fails the program in any other way. |
| Needs more time | A mentee who is doing fine but isn't ready yet moves to the next festival. That is not a drop and carries no ban. |
| Consequence of leaving | Someone dropped for non-compliance (§8.10) can't apply to the program again or exhibit at Glitter festivals, indefinitely. There is no other sanction: it does not cover other Glitter events or activities. There is no sanction when the person gives advance notice that they can't continue, or in a case of force majeure (health, family emergency); they can apply again. The team also recognizes people in person, so the ban doesn't depend on the email they used. |
| Identity data | Name and phone at application. The ID number (carnet de identidad) is collected only from the selected mentees, at acceptance. |
| Round dates | Applications open 5 December 2026 and close 20 December 2026 (La Paz time). |
| Admin access | Applications are visible to `admin` only, not `festival_admin`. |
| Image and video | Consent is **required** to apply. Mentees are expected to take part in content for Glitter's social media during the program and the festival (photos, videos, the testimonial video). They may also be asked to create their own content showing the process and publish it on their own accounts. |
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

1. **Hero.** "Programa de Apadrinamiento Glitter", one line on what it is, and two buttons: the main one and "Leer las bases". No facts block: the opening date lives in "Cómo funciona" and the one spot in "Cómo elegimos". The main button follows the call's dates, and the header and closing buttons follow the same rule:
   - Opening date set and not reached: disabled, "Postulá desde el 5 de diciembre".
   - Open: links to the form, "Postulá hasta el 20 de diciembre".
   - Closed with no upcoming opening date: disabled, "Convocatoria cerrada".

   All copy uses voseo ("Postulá", never "Postula").
2. **Qué incluye.** A tutor (an experienced Glitter illustrator) for two to four months; a space at the festival; your rejillas, as a gift.
3. **Quién puede postular.** Illustrators (for now), 18 or older, who have never exhibited. From anywhere in Bolivia, travelling to Santa Cruz on their own.
4. **Cómo elegimos.** How the mentee is selected: what is evaluated and by which parameters, plus the "no somos una escuela de dibujo" statement. The criteria themselves are still to be defined (§9).
5. **Cómo funciona.** You apply → Glitter selects 1 person → mentoring with your tutor → your tutor confirms your space → you exhibit at Glitter.
6. **Preguntas frecuentes.** Account needed to apply (no, only an email); already exhibited (not eligible); other categories (illustration only for now); cost (tutoring, space and rejillas are free; travel, lodging and merch production are on the participant); virtual or in person (the tutor decides); needing more time (moves to the next festival).
7. **Call to action.** The dated main button. There is no "Tu compromiso" section on the landing page: the commitments and the ban live in the bases page and in step 3 of the form.

Also: metadata, canonical URL and an Open Graph image like `/voluntarios`. Once the flag is on, link the page from the links page and a marketing banner.

### 4.3 Bases page and downloadable copy

- The bases text lives in one content module (structured sections) with a version constant, e.g. `MENTORSHIP_TERMS_VERSION = "2026-12-v1"`. Every application stores the version the applicant accepted, as volunteers do with `VOLUNTEER_PRIVACY_NOTICE_VERSION`. Changing the text means bumping the version.
- `/apadrinamiento/bases` renders that module.
- The PDF is generated from the **same module**, so the page and the download can't disagree. This needs a PDF library; none is installed today.
- Don't reuse the festival terms editor (`app/lib/festival-terms/`) yet. It's hard-wired to one document slug (`festival-participant-terms`) and sits inside the reservation locks. An admin-editable version can come later if the bases change often.

The section outline is in §8.

### 4.4 Application form

A three-step form on mobile, like `volunteer-application-wizard.tsx`, with the in-progress answers saved on the device (`app/lib/volunteers/draft.ts` pattern).

**Before step 1: "Antes de empezar".** Every "Postular" button lands here first, so nobody starts the form without having seen the bases. The screen shows a five-point summary of the bases (who it is for, what you get, what is on you, what you commit to, what happens if you drop out), links to the full bases and the PDF, and an "Empezar postulación" button. There is no checkbox here: the acceptance is in step 3. The summary comes from the same content module as the bases page.

**Step 1: Sobre vos**

| Field | Rules |
| --- | --- |
| Nombre completo | Required. |
| Nombre artístico | Optional. The alias the person signs their work with; shown to reviewers to find their work. |
| Email | Required. Trimmed and lowercased. One application per email per round. |
| Celular (WhatsApp) | Required. The field comes prefilled with `+591`. Validated with the existing phone validator. |
| Fecha de nacimiento | Required. 18 or older on the submission date (La Paz calendar). Under 18, "Continuar" leads to a friendly stop screen ("Este programa es para mayores de 18 años") with "Volver al programa" and "Corregir mi fecha", not a field error. |
| Departamento | Required. One of `stateOptions` (`app/lib/utils.ts:211`). |
| Ciudad | Required, free text. |

**Step 2: Tu trabajo**

| Field | Rules |
| --- | --- |
| Portafolio | Required link: Instagram, Behance, Drive, etc. Note under the field: "Revisá que el enlace sea público. Si no podemos abrirlo, no podemos evaluarte." |
| Redes | Optional extra links. |
| Contanos qué dibujás | Required, up to 500 characters. Style, themes, technique. |
| ¿Qué te gustaría vender? | Required (it is one of the four criteria), up to 500 characters. Stickers, prints, pins, etc. |
| ¿Por qué querés participar? | Required, up to 1000 characters. Placeholder: "Qué te frena hoy para feriar y qué esperás aprender". |
| ¿Ya vendiste tu trabajo de alguna forma? | Optional, up to 300 characters. Commissions, online sales. Helps calibrate the mentorship. |
| ¿Cuántas horas por semana podés dedicarle? | Required select: menos de 2, de 2 a 4, de 4 a 6, más de 6. |
| ¿Contás con un monto para producir tu primer merch? | Required select: sí, todavía no, no sé cuánto cuesta. |
| ¿Cómo te enteraste? | Required. Instagram de Glitter, TikTok, Facebook, me lo recomendó un/a amigo/a, me lo recomendó otro/a ilustrador/a, fui a un festival Glitter, otro. |

**Step 3: Compromisos.** All checkboxes are required.

- "Nunca ferié en ninguna feria" (the self-declaration).
- "Si vivo fuera de Santa Cruz de la Sierra, me comprometo a viajar por mi cuenta para participar presencialmente del festival que me asignen".
- "Declaro que el trabajo de mi portafolio es de mi autoría y que no usé inteligencia artificial generativa para crearlo, en ninguna medida".
- "Me comprometo a asistir a las sesiones y completar las tareas que me asigne mi tutor/a".
- "Autorizo el uso de mi imagen en fotos y videos del programa y del festival".
- Data processing consent (records the privacy note version).
- "Leí y acepto las bases de la convocatoria". The words "bases de la convocatoria" are the link to `/apadrinamiento/bases`, inside the label; there is no separate link line. Records the bases version.

Step 3 has no warning box about the ban: that is covered by the "Antes de empezar" summary and the bases. Submitting with any box unticked fails validation and shows an error on that checkbox.

**After submitting:** a "Postulación recibida" screen, plus a confirmation email with a copy of the answers (pattern: `app/lib/volunteers/email.ts`).

**Closed round:** after the closing date `/apadrinamiento/postular` shows "La convocatoria cerró el 20 de diciembre" with the results date and no form. On the landing page the buttons are disabled ("Convocatoria cerrada") and the closing block has no "Postular" button.

**Emails** (mockups for each): application received with the copy of the answers; repeated application; selected (confirm by a deadline, 15 January 2027 in the mockup, to be confirmed); not selected; waiting list. The last three belong to phase 3, when statuses are set.

### 4.5 Submit action

Mirror `app/lib/volunteers/actions.ts`:

- Rate limit per network address and a honeypot field.
- Re-check everything on the server: the round is open, the feature flag is on, and the Zod schema passes (age, required consents, lengths).
- One application per email per round. A duplicate gets the same "received" screen, so the form never reveals that an address has already applied. The first application stands, and that address gets a "Ya teníamos tu postulación" email telling them to reply if they need to correct something.
- Store the bases version, privacy note version and `consented_at`.
- Send the email after the response (`after()`).

### 4.6 Data model (phase 1)

**`mentorship_calls`**, one row per round:

| Column | Notes |
| --- | --- |
| `id` | serial |
| `title` | e.g. "Programa de Apadrinamiento 2027". |
| `places` | int, > 0. 1 this round. |
| `applications_open_at`, `applications_close_at` | timestamp; close > open. |
| `results_on` | date, required, no default. The La Paz calendar day applicants are told the result; the pages and emails take that date from the row. |
| `target_festival_id` | Nullable FK to `festivals`. Null until the festival is set; the page then says "el primer festival Glitter del 2027" for this round. |
| `created_at`, `updated_at` | |

The bases version is not per round: the bases are one text for the whole site, versioned in the content module (§4.3), and each application records the version it accepted. A change to the bases mid-round bumps that version; a form that showed the old one is asked to reload and accept again.

The public page shows the round that is open, or else the most recent one, as volunteers do. Until phase 3 adds a setup page, the first round is inserted with a one-off script: opens 2026-12-05, closes 2026-12-20 (end of day, La Paz), 1 place, no target festival yet.

**`mentorship_applications`:**

| Column | Notes |
| --- | --- |
| `id` | serial |
| `call_id` | FK to `mentorship_calls`, cascade. |
| `full_name`, `artist_name` (nullable), `email`, `phone`, `birthdate` | `email` normalized (check constraint); unique `(call_id, email)`. |
| `department`, `city` | |
| `portfolio_url`, `social_links text[]` | |
| `art_description`, `product_ideas`, `motivation`, `sales_experience` (nullable) | Length checks in the database as well as Zod. |
| `weekly_hours`, `merch_budget` | Enums: `lt_2`, `2_4`, `4_6`, `gt_6`; `yes`, `not_yet`, `unknown_cost`. |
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

Access: `admin` only. The dashboard layout also lets in `festival_admin` (`app/(site)/dashboard/layout.tsx:23`), so these pages and their queries need their own admin check. Applications hold birthdates and phone numbers.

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
- A round setup page: dates, places, target festival.
- Emails when accepted or rejected.
- Flag an application whose email matches someone dropped from a previous round for non-compliance (see phase 4).

**As built** (migration `0332_mentorship_review`; rules in `app/lib/mentorship/review.ts`, writes in `app/lib/mentorship/admin-actions.ts`):

- **Status.** Every status may follow every other, from "Revisión" on the application's page. `reviewed_by_user_id` and `reviewed_at` hold the last change. Accepting past the round's places, or moving someone who was already sent a result, asks for a confirmation first. A status change never sends an email, and is refused while a result email is leaving for that person. "Already sent a result" goes by the last email sent: someone taken off the waiting list and moved back to it was last told they had a place. A confirmation is bound to the warnings that were read: if they changed meanwhile, the new ones are shown instead of saving. The same holds for the round's setup.
- **Notes.** `mentorship_application_notes`, signed, never shown to the applicant.
- **Round setup.** `/dashboard/apadrinamiento/nueva` and `…/[callId]/configurar`. Dates are La Paz days, stored as the first round was (00:00 of the opening day to 23:59:59.999 of the closing day). Two rounds may not overlap. Editing a round that has applications lists what those people were already told and asks before saving; it never deletes an application or emails anyone. The places and the confirmation deadline cannot be changed while a result email is leaving.
- **Result emails.** Sent only from `…/[callId]/resultados`, by its button: selected, waiting list, not selected. `mentorship_result_emails` records each one (kind, when, by whom) and its unique `(application_id, kind)` keeps anyone from getting the same result twice; a retry after a partial failure sends only what is missing. Pending and shortlisted applications are listed and never emailed. Someone on the waiting list who is then accepted is owed the selected email; any other change after a result went out is listed for a person to handle. A send whose outcome is unknown (a timeout, a server that died) keeps its claim: it is retried under the same Resend idempotency key for 23 hours counted from the first attempt (`first_attempt_at`, migration `0333`), and only while the round still says what that attempt said (`places` and `confirm_by` are stored with it). After that it is listed as "Sin confirmar" until an admin marks whether it arrived. While a send is unconfirmed, no other result goes to that person. The send carries the places, the deadline and the results day the admin's page showed, and is refused if the round was edited since.
- **Confirmation deadline.** `mentorship_calls.confirm_by`, nullable. The selected email states it and asks the person to confirm by replying; it cannot be sent while the round has none, or once that day has passed. Replies go to the team's inbox (`Reply-To`). The button and the confirmation page of the mockup belong to phase 4.
- **Not built:** the flag for previously dropped applicants, which needs phase 4's exits.

### Phase 4: the mentorship

- **`mentorships`** table, created from an accepted application: mentee, tutor (a `users` row), start date, planned end (two to four months), status, readiness confirmation (who and when), reservation id once the space is given.
- **Account and identity.** A stand reservation belongs to a user, so an accepted mentee creates a Glitter account with the same email when accepted. Link it to the application. This is also when the ID number is collected, together with the signed commitment: only the selected mentees give it, so the site never stores ID numbers for people who weren't chosen.
- **More time.** A mentee who is doing fine but isn't ready moves to the next festival: change the mentorship's target festival and planned end. No exit is recorded.
- **Tutor confirms readiness**, then an admin assigns the free space through the stand grant (§6). Rejillas are a gift, so they're only a note, not a store order.
- **Exits.** Record the kind of exit, plus a reason, who and when:
  - `completed`.
  - `dropped`: by the program, for non-compliance as the bases define it (§8.10), after the 7-day notice, or directly for generative AI use.
  - `withdrew`: the person gave advance notice that they can't continue, or it was force majeure.

  Only a `dropped` exit carries the sanction of §8.10, and only that one:
  - it blocks future applications to the program (matched by email and by the ID number collected at acceptance), and
  - it blocks exhibiting at Glitter festivals: a sanction on the account that stops stand reservations if they have one, and a check against the same identity at participant sign-up if they don't.

  It does not touch other Glitter events or activities, such as volunteering or talks. A `withdrew` exit carries no sanction, and the person can apply again.
- **Badge.** "Apadrinado/a Glitter" on the public profile once they exhibit.
- **Possibly later:** a tutor view of their mentee, tracking sponsor contributions, other categories.

---

## 8. Bases outline (Spanish, to be written in full)

1. **Objetivo del programa.**
2. **Quién puede postular.** Ilustradores/as (por ahora), personas de 18 años o más el día de la postulación, que nunca hayan feriado en ninguna feria, de cualquier ciudad de Bolivia.
3. **Qué incluye.** Tutoría de 2 a 4 meses con un/a ilustrador/a de Glitter; un espacio sin costo en el primer festival Glitter del 2027; rejillas (cubos) de regalo.
4. **Qué no incluye.** La producción de merch. Solo para quienes viven fuera de Santa Cruz de la Sierra, también el traslado y la estadía; the copy must not read as if everyone had to travel.
5. **Modalidad y duración.** Reuniones virtuales o presenciales; modalidad, cantidad, horarios y contenido los define el/la tutor/a. La duración (2 a 4 meses) depende del nivel de cada persona y de lo que necesite aprender antes de su primer festival.
6. **Postulación y selección.** Postulaciones del 5 al 20 de diciembre de 2026, 1 cupo. El equipo de Glitter revisa todas las postulaciones y entrevista a quienes preselecciona. The bases do not state that the decision is final. El 8 de enero de 2027 se avisa el resultado por correo a todas las personas que postularon, queden o no. Quien no queda puede volver a postular en próximas convocatorias.
7. **Compromisos del/la participante.** Asistir a las sesiones, completar las tareas, viajar por su cuenta si vive fuera de Santa Cruz de la Sierra, feriar en el festival asignado, participar en el contenido para las redes sociales de Glitter (fotos, videos y el video testimonial) y, si se le pide, crear contenido propio mostrando su proceso y publicarlo en sus redes.
8. **Trabajo propio, sin IA generativa.** Todo el trabajo del portafolio, y lo que se produzca y venda durante el programa, tiene que ser de autoría propia. No se aceptan diseños creados con IA generativa, en ninguna medida. Usarla es motivo para descartar la postulación o dar de baja.
9. **Confirmación del espacio.** El espacio se confirma cuando el/la tutor/a considera que la persona está lista. Las medidas del espacio y el sector se definen al finalizar el programa.
10. **Baja del programa.**
   - Incumplimiento: faltar a 2 sesiones sin avisarle antes al/la tutor/a; pasar más de 2 semanas desde la fecha acordada sin entregar una tarea; no presentarse al festival asignado sin avisar; usar IA generativa en cualquier diseño durante el programa.
   - Antes de la baja, Glitter avisa por correo y la persona tiene 7 días para ponerse al día. El uso de IA generativa es baja directa, sin ese plazo (to confirm).
   - Sanción: quien es dado/a de baja no puede volver a postular al programa ni feriar en los festivales de Glitter indefinidamente. No hay otra sanción.
   - Sin sanción: si la persona avisa con anticipación que no puede seguir, o por fuerza mayor (salud, emergencia familiar). En esos casos puede volver a postular.
11. **Uso de imagen.** Autorización para fotos y videos del programa y del festival, incluido el contenido para las redes sociales de Glitter.
12. **Datos personales.** Los datos del formulario se guardan para evaluar la postulación y contactar a la persona. Las bases no indican por cuánto tiempo. El carnet de identidad se pide solo a las personas seleccionadas, y las bases dicen para qué: confirmar la identidad y la mayoría de edad, y registrar la participación. No se usa para otra cosa ni se comparte con terceros.
13. **Cambios y casos no previstos.** Si las bases cambian, se publica la nueva versión en la página, con número y fecha, y se avisa por correo a quienes ya postularon. Lo que las bases no contemplan lo resuelve el equipo de Glitter.

Clauses 8, 10, 11 and 12 carry real consequences. Someone with legal training should review their final wording before publishing.

---

Inclusive language, for every text of the program: use the slash form (tutor/a, ilustrador/a, ilustradores/as, un/a, listo/a) or a neutral wording ("las personas seleccionadas", "quienes postularon"). Never the masculine alone. The one exception is the hero question, which spells it out: "¿Sos ilustrador o ilustradora…?".

---

## 9. Open questions

1. **Legal review.** The sanction (§8.10), image use (§8.11) and personal data / carnet (§8.12) clauses were written without legal advice.
2. **Sanction numbers.** 2 missed sessions, 2 weeks overdue and 7 days to correct are proposals to confirm, as is counting a festival no-show as non-compliance. The ban on exhibiting is indefinite (decided).
3. **Selection process.** To confirm: the Glitter team evaluates, and preselected applicants are interviewed between 20 December 2026 and 8 January 2027.
4. **Data retention.** The bases do not state how long application data is kept (removed at the owner's request). Worth raising in the legal review.
5. **AI policy.** Decided: no generative AI in any measure (bases §8 and the authorship checkbox). To confirm: that using it leads to discarding the application or a baja.
6. **FAQ answers to confirm.** Applications are individual (no duos); Glitter takes no commission on sales; selling by commission or online does not count as having exhibited; no cost figure is given for producing merch.
7. **Waiting list.** Added to the bases and emails; how many people it holds and until when a place can be offered are not defined.
8. **Target festival.** Described as "el primer festival Glitter del 2027"; `target_festival_id` is set once that festival exists.

Selection criteria shown on the landing page (final copy):

- **Tu base en ilustración.** Que tu portafolio muestre dominio del dibujo y un trabajo constante.
- **Tu estilo.** Que tu obra tenga una identidad propia y reconocible.
- **Potencial para feriar.** Que tu trabajo pueda convertirse en productos como stickers, prints o pines.
- **Motivación y compromiso.** Por qué querés feriar y si podés sostener el programa de 2 a 4 meses.
