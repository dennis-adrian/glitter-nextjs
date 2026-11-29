# Implementation: Festival finance — expected vs. actual, and the Excel export

**Product:** Glitter
**Date:** 2026-11-29
**Status:** Planned — nothing in this document is built yet
**Target:** Next.js 16 App Router, React 19, PostgreSQL/Drizzle
**Base branch:** `develop`
**Owner:** Dennis

---

## 1. Decision

The festival finance page (`/dashboard/festivals/[id]/finance`) answers "what had to be collected, what was
collected and how it was paid". It cannot answer "how was this edition expected to go, and how did it go",
because it only knows cobros: a stand nobody reserved, or one that was never enabled, appears nowhere, and no
listing price is shown at all.

Add the stand inventory to the same page and export:

1. an **"Esperado y real" card** on the page: listing value of every stand created, final price of what was
   reserved, and where the difference went;
2. an **Excel workbook** replacing today's CSV: two sheets to read (Resumen, Por sector) and four of flat
   data (Espacios, Cobros, Extras, Descuentos).

Delivered as **eight small PRs** (§7), each green and shippable on its own. Two tracks run in parallel and
only meet in the last two PRs, so a slow review on one does not block the other.

### Decisions already taken

| #   | Decision                                                                                 | Consequence                                                                                                  |
| --- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| D1  | The export is one `.xlsx` workbook, written with `write-excel-file`                      | New dependency (MIT, one transitive dependency: `fflate`). Capabilities verified in a spike — §6.            |
| D2  | "Expected" is the **current** listing price of each stand                                | Not a snapshot of the day the festival was published. Said in the UI and in the file. Freeze is PR 9, later. |
| D3  | A full table's cobro is split across its two stands in proportion to their listing price | Per-stand figures make sense and column totals still add up. The Cobros sheet keeps the cobro whole.         |
| D4  | The workbook replaces "Exportar CSV"                                                     | Same route, same button position; `csv.ts` is deleted in PR 8. The Cobros sheet is a superset of the CSV.    |
| D5  | Admin only, like the page                                                                | No change to `requireAdmin()` on the page or the route.                                                      |
| D6  | The word **factura** appears in no display string                                        | _Cobro_ / _monto_, as on the rest of the page. The view test already asserts it.                             |

### Not in scope

- Expenses, payroll, merch revenue and anything else in `docs/IMPLEMENTATION-finanzas.md`. This is stand
  income only, on the existing page.
- Trend charts and period pickers. A festival is one fixed event.
- Any schema change, except the optional PR 9.

---

## 2. What exists today

| Piece                                                         | What it does                                                                     |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `app/lib/festivals/finance/queries.ts`                        | `fetchFestivalFinance(id)` → `{ festival, summary, rows, … }`, one row per cobro |
| `app/lib/festivals/finance/summary.ts`                        | Pure totals: gross, discounts, write-offs, net, collected, credit buckets        |
| `app/lib/festivals/finance/csv.ts`                            | One CSV line per cobro                                                           |
| `app/(site)/dashboard/festivals/[id]/finance/export/route.ts` | Serves the CSV                                                                   |
| `app/components/festivals/finance/festival-finance-view.tsx`  | KPI strip and the cards                                                          |

Two things found while reading it, both fixed by this plan:

- **The "Espacio" column is wrong.** `queries.ts` builds it as `stands.label || String(stands.stand_number)`,
  which prints `A` for stand `A1`. The house formatter is `formatStandLabel` (`label + standNumber`), and a
  full table should read `A1 y A2` (`reservationStandLabel`). Found by reading the code; not yet reproduced
  against data. Fixed in PR 1.
- **Stand income is not only the cobro.** A partner added late pays the shared-price difference in credits
  through `reservation_feature_actions`, outside the cobro, and a full table is one cobro over two stands.
  Any per-stand figure has to account for both.

---

## 3. Definitions

These are the rules every PR implements. They live in code as one pure module (PR 2) so the page and the
workbook cannot disagree.

### 3.1 Which stands

Every row of `stands` with `festival_id = :id`, whatever its status, left-joined to `festival_sectors` for
the sector name and order. A stand with no sector is grouped under "Sin sector".

### 3.2 Listing value

`stands.individual_price`, as it is now (D2). The shared price (`stands.shared_price`) and the table price
(`stand_groups.full_table_price` where `type = 'full_table'`) are shown as reference columns in the Espacios
sheet and never summed.

### 3.3 Who occupies a stand

Through membership, never through `stand_reservations.stand_id` alone:

- a stand is occupied by reservation R when `stand_reservation_stands` has a row for it with
  `released_at IS NULL` and R's status is `pending`, `verification_payment` or `accepted`;
- a reservation with **no** member rows at all falls back to its own `stand_id` (rows older than migration
  0264 are backfilled, but fixtures and any gap still read correctly).

This is the same predicate as `OCCUPYING_RESERVATION_STATUSES` and
`stand_reservation_stands_active_stand_unique`, so at most one reservation occupies a stand.

### 3.4 Situation of a stand

Exactly one, first match wins:

| Situation     | Label              | Rule                                                               |
| ------------- | ------------------ | ------------------------------------------------------------------ |
| `reserved`    | Reservado          | Occupied, and the reservation has at least one non-cancelled cobro |
| `given_away`  | Cedido (sin cobro) | Occupied, and the reservation has no non-cancelled cobro           |
| `not_enabled` | Sin habilitar      | Not occupied and `stands.status = 'disabled'`                      |
| `unreserved`  | Sin reservar       | Not occupied, any other status                                     |

`given_away` matches the page's existing "Espacios sin cobro" (`loadFreeReservations`).

### 3.5 Money per stand

For a `reserved` stand, take the reservation's non-cancelled cobros and their tenders
(`fetchInvoiceTenders`, `keptTender`), exactly as `summary.ts` does:

| Field         | Source                                                                         |
| ------------- | ------------------------------------------------------------------------------ |
| `base`        | `invoices.original_amount`                                                     |
| `discount`    | `invoices.discount_amount`                                                     |
| `writeOff`    | `max(0, original − discount − amount)`                                         |
| `final`       | `invoices.amount`                                                              |
| `cash`        | `keptTender(tender).cash`                                                      |
| `credits`     | `keptTender(tender).credits`                                                   |
| `submitted`   | `tender.submittedCashAmount`                                                   |
| `outstanding` | `tender.outstandingAmount`                                                     |
| `extras`      | Unreversed feature spends whose action has `reservation_id` = this reservation |

**Split (D3).** When the reservation occupies more than one stand, each field is split across its active
members in proportion to their listing value; if every listing value is 0 the split is equal. The split is
done in integer cents and the last member takes the remainder, so the parts always sum to the whole.

**Money that belongs to no live stand.** Kept cash, kept credits and extras on a cancelled, rejected or
released reservation — or on a cancelled cobro of a live one — go to `inactiveCollected` on the stand the
reservation points at (`stand_reservations.stand_id`). Anything whose stand is not in §3.1, and feature
spends with no reservation, go to a festival-level `unassigned` set of the same fields. It is zero on
consistent data, and the Resumen shows it only when it is not.

### 3.6 The bridge

```
listValue(all stands)
  − listValue(not_enabled)
  − listValue(unreserved)
  − listValue(given_away)
  + adjustment                      ← shared stands, full tables, late-partner prepayments, price changes
  = base price        (= summary.gross)
  − discounts − write-offs
  = final price       (= summary.net)
```

`adjustment` is defined as `summary.gross − listValue(reserved)`, so the bridge closes by construction and
the line absorbs every reason a reserved stand was billed something other than its individual listing price.

### 3.7 Invariants

Asserted in unit tests (PR 2) and against a real database (PR 3):

1. The four situation counts sum to the number of stands.
2. `Σ base`, `Σ discount`, `Σ writeOff`, `Σ final`, `Σ outstanding` over stands, plus the same fields of
   `unassigned`, equal `summary.gross`, `.discounts`, `.writeOffs`, `.net`, `.outstanding`.
3. `Σ (cash + credits + extras + inactiveCollected)` over stands, plus `unassigned`, equals
   `summary.collected`.
4. The bridge in §3.6 closes.

Invariants 2 and 3 are what let the Espacios sheet's totals row match the page.

---

## 4. The page

One new card, **"Esperado y real"**, placed between the KPI strip and "Del precio base a lo cobrado":

1. **Three figures:** Valor de lista (N espacios creados) · Precio final (N espacios reservados) ·
   Diferencia (% realizado).
2. **One segmented bar** of the listing value by situation, with a legend row per situation: count, amount,
   share. One bar for the whole composition rather than a bar per line.
3. **"De lo reservado al precio base":** listing value of what was reserved, the adjustment, base price.
   Three rows of numbers, ending exactly where the next card begins.
4. **"Por sector":** reserved of created, listing value, final price, difference, % realised, with a thin bar
   per row and a total. A table from `md` up; stacked rows below it.
5. A footnote: _"El valor de lista usa el precio individual actual de cada espacio."_

Also:

- Each KPI card gains a data-only line under the figure (e.g. `3 reservas · Bs400 en revisión`).
- The page shows the card, and enables the export, whenever the festival has stands — today both wait for
  the first cobro. `FinanceEmptyState` stays for the cobros part.

Responsive rules from `AGENTS.md` apply: every row is `min-w-0` text beside a `shrink-0` amount, labels
wrap rather than truncate, and the sector table is replaced (not scrolled) on phones. Checked at 320px.

---

## 5. The workbook

File name `finanzas-festival-{id}-{yyyy-mm-dd}.xlsx`, served by the existing export route.

| Sheet      | Kind | Content                                                                                                               |
| ---------- | ---- | --------------------------------------------------------------------------------------------------------------------- |
| Resumen    | Read | Esperado y real · Dónde quedó la diferencia · Del precio final a lo cobrado · Todo lo cobrado · notes                 |
| Por sector | Read | One row per sector: created, reserved, given away, unreserved, not enabled, listing value, final price, difference, % |
| Espacios   | Data | One row per stand created (§3.1), 25 columns in four bands                                                            |
| Cobros     | Data | One row per cobro, cancelled reservations included — today's CSV plus date, modality, due date                        |
| Extras     | Data | One row per unreversed feature spend                                                                                  |
| Descuentos | Data | One row per code, plus write-offs                                                                                     |

**Data sheets share one layout**, built by one helper:

- row 1: band labels over groups of columns (Espacio · Reserva · Cobro · Resultado), merged;
- row 2: totals, as `SUBTOTAL(109, …)` formulas, so they follow whatever filter is applied;
- row 3: column headers, with an auto-filter;
- row 4 on: flat data, one record per row, no merged cells, no blank rows;
- rows 1–3 and the identifying columns are frozen.

**Read sheets hold plain values**, not formulas (see the cached-value risk in §8).

Espacios columns, in order:

- **Espacio:** Sector · Espacio · Categoría · Estado del espacio · Precio de lista · Precio compartido ·
  Mesa completa con · Precio mesa completa
- **Reserva:** Situación · Reserva · Participante · Estado de la reserva · Modalidad
- **Cobro:** Precio base · Código · Descuento · Condonación · Precio final · Pago directo · Créditos ·
  Comprobante en revisión · Por cobrar · Extras (créditos) · Cobrado en reservas no vigentes
- **Resultado:** Precio final − lista

Formats: money `#,##0.00`; differences `+#,##0.00;[Red]-#,##0.00;0.00`; dates as real date cells built from
the calendar day in `America/La_Paz`. Text cells are written as strings, so a participant name starting
with `=` stays text — no formula-injection guard is needed, unlike CSV.

---

## 6. What the spike verified about `write-excel-file` 4.1.1

Run outside the repo, output opened with LibreOffice and openpyxl:

| Need                                | Result                                                                                                                                                                                          |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Several sheets, column widths       | Supported (`[{ data, sheet, columns }]`)                                                                                                                                                        |
| Buffer for a route handler          | `await writeExcelFile(sheets).toBuffer()` from `write-excel-file/node`                                                                                                                          |
| Formulas                            | `{ type: "Formula", value }`. Pass the formula **without** a leading `=` — the library writes the string verbatim into `<f>`, and the canonical form has none. LibreOffice computed both forms. |
| Merged band cells                   | `columnSpan`                                                                                                                                                                                    |
| Frozen rows and columns             | `stickyRowsCount`, `stickyColumnsCount`                                                                                                                                                         |
| Number formats, incl. red negatives | Custom `format` strings pass through to `styles.xml`                                                                                                                                            |
| Dates                               | `Date` + `format`; serialised from the UTC day                                                                                                                                                  |
| Bold, fill, wrap                    | `fontWeight`, `backgroundColor`, `wrap`                                                                                                                                                         |
| **Auto-filter**                     | **Not built in.** A 6-line custom `Feature` inserting `<autoFilter ref="…"/>` after `</sheetData>` works and is read back correctly.                                                            |
| Text that looks like a formula      | Stored as a shared string; stays text                                                                                                                                                           |
| **Cached formula results**          | **Not written.** A viewer that does not calculate shows formula cells empty — §8.                                                                                                               |

Not verified, because neither is available in the sandbox: Microsoft Excel and Google Sheets. PR 6 and PR 8
carry a manual check for both.

---

## 7. Delivery: eight PRs

```
Track A (page)      PR 1 ──┐
                    PR 2 ──► PR 3 ──► PR 4 ──► PR 5
                                 │
Track B (workbook)  PR 6 ────────┴──► PR 7 ──► PR 8
                                                      PR 9 (optional, needs a migration)
```

PR 1, PR 2 and PR 6 have no dependencies and can be opened on day one. Every PR targets `develop`, follows
Conventional Commits, and leaves `pnpm exec vitest run` and `pnpm build` green. Sizes are estimates of the
diff a reviewer reads, tests included.

### PR 1 — `fix(finance): name the stand, and both halves of a full table, in the cobros export`

- **Why first:** a standalone bug fix, visible today, independent of everything else.
- **Changes:** `queries.ts` loads each reservation's member stands and builds `standLabel` with
  `reservationStandLabel`; no change to `csv.ts`.
- **Tests:** extend `finance.integration.test.ts` with a labelled stand and a two-member reservation.
- **Done when:** the CSV shows `A1` and `A1 y A2`.
- **Size:** ~60 lines.

### PR 2 — `feat(finance): stand inventory model`

- **Scope:** pure code only. No database, no UI.
- **New:** `app/lib/festivals/finance/inventory.ts` — types `FinanceStand`, `StandSituation`,
  `StandInventory`; `splitMoney(amount, weights)`; `buildStandInventory(input)` implementing §3.3–§3.6 and
  returning per-stand rows, per-sector totals, situation totals, the bridge and `unassigned`.
- **Tests:** `inventory.test.ts` — one case per rule in §3.4 and §3.5 (full-table split, cents remainder,
  zero-price split, released half, cancelled reservation that kept its payment, cancelled cobro on a live
  reservation, feature spend with no reservation, stand outside the festival) and the four invariants of
  §3.7 on a mixed fixture.
- **Done when:** the module is exported and unused.
- **Size:** ~250 lines of code, ~300 of tests. The largest PR, but every line is a pure function.

### PR 3 — `feat(finance): load the stand inventory with the festival's finance`

- **Depends on:** PR 2.
- **Changes:** `queries.ts` gains `loadStands`, `loadReservationMembers` and `loadReservationHolders`
  (owner, or the external participant when there is no owner); `loadFeatureSpends` also returns
  `reservationId`, `createdAt` and the actor's name; `fetchFestivalFinance` returns `inventory`. The page
  does not read it yet.
- **Tests:** `finance.integration.test.ts` — add a disabled stand, an unreserved one and a full table to the
  fixture, then assert situations, the split and invariants 2–4 against the real `summary`. The file is
  already in `test:integration`, so `package.json` does not change.
- **Done when:** the invariants hold on Postgres.
- **Size:** ~200 lines.
- **Run with:** `pnpm db:test:up && pnpm migrate:test && pnpm test:integration`.

### PR 4 — `feat(finance): show expected against actual on the finance page`

- **Depends on:** PR 3.
- **Changes:** `festival-finance-view.tsx` gains the card's first three parts (§4.1–4.3) and the footnote;
  `page.tsx` shows the card whenever the festival has stands.
- **Tests:** `festival-finance-view.test.tsx` — figures, legend, bridge, "never says factura", and the
  stands-but-no-cobros state.
- **Done when:** screenshots at 320px, 390px and desktop are in the PR, with no horizontal overflow.
- **Size:** ~250 lines.

### PR 5 — `feat(finance): break expected against actual down by sector`

- **Depends on:** PR 4.
- **Changes:** the "Por sector" table (§4.4), its stacked phone layout, and the count line on each KPI card.
- **Tests:** table rows and total; the KPI lines.
- **Size:** ~180 lines.

### PR 6 — `feat(spreadsheets): workbook writer`

- **Depends on:** nothing. Can be reviewed while Track A is in progress.
- **Changes:** add `write-excel-file` to `package.json`. New `app/lib/spreadsheets/workbook.ts`: a small
  typed model (`ReadSheet`, `DataSheet` with columns `{ header, band, width, kind }`) and
  `writeWorkbook(sheets): Promise<Buffer>`, which lays out the three header rows of §5, writes the
  `SUBTOTAL` formulas, freezes panes and adds the auto-filter feature. Knows nothing about finance.
- **Tests:** `workbook.test.ts` — the layout function is pure (model in, cell matrix out) and is asserted
  directly; one smoke test writes a buffer and reads `xl/worksheets/sheet1.xml` back with a ~30-line
  `node:zlib` zip reader kept in the test file, to assert the formula, the filter range and the frozen pane.
- **Manual check, in the PR description:** the smoke file opened in Excel and in Google Sheets; filter a
  column and watch the totals row change.
- **Done when:** `pnpm build` passes with the ESM package imported from a server module.
- **Size:** ~200 lines of code, ~150 of tests, plus the lockfile.

### PR 7 — `feat(finance): build the festival finance workbook`

- **Depends on:** PR 3 and PR 6.
- **Scope:** pure code only — `FestivalFinance` in, sheet models out. No route.
- **New:** `app/lib/festivals/finance/workbook.ts` with one builder per sheet of §5, and the Spanish labels
  for stand status, situation and modality.
- **Tests:** `workbook.test.ts` — a fixture through every builder; Espacios totals equal the summary
  (invariants 2–3 again, at the sheet level); Resumen's "Dónde quedó la diferencia" sums to the difference;
  no cell contains "factur".
- **Size:** ~350 lines of code, ~200 of tests. If that reads as too much, split into 7a (Resumen, Por
  sector) and 7b (the four data sheets) — the builders are independent.

### PR 8 — `feat(finance): export the finance workbook`

- **Depends on:** PR 7.
- **Changes:** `export/route.ts` returns the workbook
  (`application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, `private, no-store`);
  the header button becomes "Exportar Excel" and is enabled whenever the festival has stands; `csv.ts` is
  deleted.
- **Tests:** a route test for the 401, the 404 and the headers; update the view test's button label.
- **Manual check, in the PR description:** a real festival's file opened in Excel, Google Sheets and on a
  phone; the Espacios totals compared with the page.
- **Size:** ~80 lines.

### PR 9 (optional) — `feat(finance): freeze the expected value of an edition`

Not needed for the above. It implements P5 of `docs/IMPLEMENTATION-finanzas.md` §7.1: additive columns
`projected_stand_income`, `projected_stand_count`, `projected_snapshot_at` on `finance_festival_settings`,
an admin action "Fijar valor esperado", and the card and Resumen comparing against the frozen figure and
showing how far current prices have drifted from it.

It needs a migration, and **applying migrations is Dennis's call** — so it is last, separate, and only
started on request.

---

## 8. Risks

| Risk                                                                                                                                                                            | Mitigation                                                                                                                                                                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Formula cells carry no cached result.** Excel, Sheets, Numbers and LibreOffice calculate on open; a viewer that does not (a phone's file preview) shows the totals row empty. | Only the totals row of data sheets is a formula. Everything on Resumen and Por sector is a plain number. If the preview matters, a follow-up injects `<v>` beside each `<f>` through the same `Feature` hook — the values are already known. |
| **Excel or Sheets rejects something LibreOffice accepts** (the auto-filter element, the formula form).                                                                          | Manual check in PR 6, before any finance code depends on it. Fallback for the filter: also emit the `_xlnm._FilterDatabase` defined name, which is what Excel itself writes.                                                                 |
| **Listing prices are live**, so "expected" moves if a price is edited mid-sale.                                                                                                 | Stated in the card and in the file (D2). PR 9 removes it.                                                                                                                                                                                    |
| **The split of a full table is an allocation**, not a recorded fact.                                                                                                            | Stated in the file's notes; the Cobros sheet keeps the cobro whole.                                                                                                                                                                          |
| **A festival with data older than the membership table** resolves occupancy differently.                                                                                        | The `stand_id` fallback in §3.3, covered by a test with no member rows.                                                                                                                                                                      |
| **Bundling** an ESM-only package into a route handler.                                                                                                                          | `pnpm build` is a done-criterion of PR 6.                                                                                                                                                                                                    |

---

## 9. Verification, end to end

After PR 8, on a database that is not production (resolve and state `POSTGRES_URL` first, per `AGENTS.md`):

1. `pnpm seed`, open `/dashboard/festivals/{id}/finance` as `admin+clerk_test@example.com`.
2. The card's "Precio base" equals the first row of "Del precio base a lo cobrado".
3. Export. In the file: Espacios has one row per stand, including `disabled` ones; its totals row matches the
   page's Precio base, Total con descuentos, Por cobrar and Cobrado.
4. Filter Espacios to one sector: the totals row equals that sector's row in "Por sector".
5. The seeded two-stand reservation (`Z902 y Z903`) appears as two rows whose amounts sum to its one row in
   Cobros.
6. As `festival-admin+clerk_test@example.com`: the page is a 404 and the export a 401.
