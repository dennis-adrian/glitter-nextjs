# Commits

- Following the Conventional Commits guideline, write commit messages that briefly describe the staged changes. The commit message can be a one-liner subject, or a subject plus a body based on how large the diff is

# Responsive UI

- Every component and element must work at phone width (320–430px, often as the installed PWA) as well as on desktop. Nothing may run past its container or the screen.
- Size every element for its longest real value, not the sample: festival, product and person names, amounts, dates, emails and interpolated strings.
- `Button` is one line at a fixed height by default. Give it `wrap` (or `buttonVariants({ wrap: true })` on a link styled as a button) whenever its label carries data or is a long static string, so the label wraps and the button grows.
- Give a text column `min-w-0` when it sits next to a fixed-width or `shrink-0` sibling.
- Prefer wrapping to truncating. Truncate only when the full value is shown elsewhere on the same screen.
- Emails, URLs and one-word names need `wrap-anywhere`; text with spaces needs `break-words`.
- Wide tables go inside an `overflow-x-auto` wrapper.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Database targets

- `.env.local`'s `POSTGRES_URL` has **no fixed target**. It gets repointed depending on what is being worked on, so do not assume it — including from this file. Resolve it and state the host/port/database you got before any command that reads or writes the database, starts a dev server, or reports on schema state.
- Last observed 2026-09-04: `POSTGRES_URL` → `localhost:5432/glitter_dev`. Treat that as a sample, not a fact.
- When a URL resolves to Railway, treat it as production: read-only unless asked, and never a seed, a test suite, or a dev server. Applying migrations is always Dennis's call, and one-way.

# Integration tests

- `migrate:test` and `test:integration` build their own connection string from `compose.test.yml`'s fixed credentials and `GLITTER_TEST_DB_PORT`. Nothing to export, and `.env.local` cannot redirect them at a real database.
- On a local machine, spin up a disposable Postgres per worktree with Docker. Full procedure: [docs/testing-with-docker-postgres.md](docs/testing-with-docker-postgres.md).

```bash
pnpm db:test:up && pnpm migrate:test && pnpm test:integration
```

- Set `GLITTER_TEST_DB_PORT` (default `55432`) when running concurrent worktrees, so each gets its own container and port. It has to be set for every one of the three commands.
- Override `POSTGRES_URL` in the shell before running `pnpm dev` against a scratch database — `process.env` wins over `.env.local`.
- The suites still refuse any database whose name lacks `test`/`ci`, as a backstop.
- `pnpm db:test:down` stops the container and keeps the volume; `pnpm db:test:logs` tails it.

## Cursor Cloud specific instructions

Glitter (`glitter-nextjs`, "Productora Glitter") is a Spanish-language Next.js 16 (App Router, Turbopack, React 19) festival-operations platform: public storefront (`/merch`, `/supplies`), participant portal, admin dashboard, stand reservations, and store orders. Data lives in PostgreSQL via Drizzle ORM. Standard scripts are in `package.json`; product docs are in `docs/PRD-*.md`.

Environment notes for this VM (the startup update script already runs `pnpm install`):

- Node: the repo requires Node `>=24` and pins `24.22.1` (the October 2026 security release) in `.nvmrc`, but the base image's default `node` on `PATH` (`/exec-daemon/node`) is Node 22. A Node 24 install (via `nvm`) is preferred on `PATH` through `~/.bashrc`, so interactive shells get Node 24. If `node -v` shows anything other than the `.nvmrc` version, run `nvm install` (reads `.nvmrc` and installs it if missing), then `export PATH="$HOME/.nvm/versions/node/v24.22.1/bin:$PATH"` and check `node -v` again.
- PostgreSQL runs locally (apt package, cluster `16 main` on port 5432). Start it with `sudo pg_ctlcluster 16 main start` if it is not already running (`sudo pg_lsclusters` to check). Local role/DBs: role `glitter`/`glitter`, databases `glitter_dev` and `glitter_test`. Postgres is **not** a dashboard secret; always use those local URLs on this VM.
- If that local service is unavailable or a worktree needs its own isolated test DB, follow [`docs/testing-with-docker-postgres.md`](docs/testing-with-docker-postgres.md). Never use a remote deployment database for destructive integration tests.
- Secrets: dashboard secrets are already injected into this VM. Do **not** invent `*_placeholder_not_real` keys, do **not** copy empty values from `.env.example` into `.env.local`, and do **not** source a hand-written placeholder file into the shell. Next.js prefers `process.env` over `.env.local`, so a placeholder in the shell hides the real Clerk/UploadThing/Resend keys and public pages 500.
  - `CLOUD_AGENT_ALL_SECRET_NAMES` is the full dashboard list. `CLOUD_AGENT_INJECTED_SECRET_NAMES` is only the subset copied onto **this** process; missing names often still exist on a parent `/proc/<pid>/environ` (commonly the `/exec-daemon/node` supervisor).
  - Before `pnpm dev`, `pnpm seed`, sourcing `.env.local`, or any Clerk-backed check, run `pnpm env:sync`. That rewrites git-ignored `.env.local` from process/parent secrets plus local Postgres and refuses to write placeholders when a real value exists. `pnpm dev` / `pnpm migrate` / `pnpm seed` already run this first.
  - If `pnpm env:sync` prints `clerk=missing`, stop and say the dashboard Clerk secrets are unavailable. Never fabricate well-formed fake keys so the app "boots".
  - Resend is a no-op only when `VERCEL_ENV` is development: staging (preview) deployments send real email, bulk invitations included. PostHog stays a no-op unless `VERCEL_ENV` is production. Do not treat a redacted `VERCEL_ENV` as a missing secret.
  - Web push (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`) is optional: without them push is off and the avisos control says so. Push is never a no-op when they are set, in development too. A pair generated locally with `pnpm exec web-push generate-vapid-keys` is legitimate (unlike fabricated Clerk keys), but never commit it, and against a shared database use that database's pair: devices subscribed with another key are left for a server that has it.
- Apply migrations after schema changes: `pnpm migrate` (dev DB), or `pnpm migrate:test` for the disposable Docker Postgres. `migrate:test` builds its own connection string from `compose.test.yml`'s fixed credentials and `GLITTER_TEST_DB_PORT`, so there is nothing to export and `.env.local` cannot redirect it at a real database.

```bash
export GLITTER_TEST_DB_PORT=55432
pnpm db:test:up && pnpm migrate:test
```

- **`scripts/migrate.ts` has no test/ci name guard of its own** — it migrates whatever `POSTGRES_URL` resolves to, and applying is one-way. Only `pnpm migrate:test` is safe to run unattended; `pnpm migrate` targets whatever `.env.local` currently points at, which is not fixed and has been Railway. Check before running it.

- After migrate, run `pnpm seed` for Clerk demo users + local profiles (see **Development seed** below). Merch products, variants, and independent collections are seeded with local demo artwork.
- Commands: env file `pnpm env:sync`; dev server `pnpm dev` (http://localhost:3000); lint `pnpm exec eslint .` (repo currently has pre-existing lint errors/warnings — there is no `lint` npm script); unit tests `pnpm exec vitest run`; integration tests `pnpm test:integration` (needs the migrated Docker Postgres from `pnpm db:test:up` + `pnpm migrate:test`); build `pnpm build` (runs `drizzle-kit generate` then `next build`).
- `next dev` rewrites the `nextjs-agent-rules` block in this file (`next build` does not); commit that change rather than fighting it.

## Development seed (demo users)

`pnpm seed` is **dev-only** and idempotent. It upserts Clerk development users (`+clerk_test` emails) plus matching rows in local Postgres.

- Gate: requires `CLERK_SECRET_KEY` starting with `sk_test_`, and refuses `VERCEL_ENV`/`NODE_ENV=production` (or `ALLOW_DEV_SEED=false`).
- Password: `SEED_DEMO_PASSWORD`, or default `Glitter-Dev-Seed-1!` when unset.
- Notification mail: `SEED_DEMO_EMAIL_BASE` is subaddressed per role (`base+admin@…`); unset it defaults to the undeliverable `glitter-demo@example.test`, so set it to a real inbox when you need to read seed mail.
- Accounts: `admin+clerk_test@example.com` (admin), `festival-admin+clerk_test@example.com`, verified participants (role `user`) `illustration+clerk_test@example.com` / `gastronomy+clerk_test@example.com` / `entrepreneurship+clerk_test@example.com`, and `pending+clerk_test@example.com`. The unused `artist` role and deprecated `new_artist` category are not seeded.
- OTP for `+clerk_test` addresses on Clerk development instances is `424242`.

## Credentials development fixtures

- `pnpm seed` also runs `scripts/seed/credentials.ts` on the most recent festival, behind the same development-only gate: two volunteer roles, accepted volunteer applications with and without a role plus one pending, one external participant with its own reservation (stand `Z901`), and a two-stand reservation (`Z902 y Z903`) for `illustration+clerk_test@example.com`, two Glitter team members selected for the festival and a one-off lot of 6 unnamed credentials ("Prensa (demo)"), and one print batch covering the external, the first volunteer and the first team member, so printed and new rows show side by side. Idempotent: rows are found by fixed name, email or stand before they are created.

## Merch development fixtures

- `pnpm seed` includes products and collections after users/festivals. `pnpm seed:merch` seeds only the merch fixtures, with the same development/local-database gate.
- Run `pnpm env:sync` first and supply the isolated Docker `POSTGRES_URL` explicitly, as in `docs/testing-with-docker-postgres.md`.
- Fixtures include sizes (one sold out), sale/presale/out-of-stock items, hidden merch, a supplies control item, independent collections, an optional festival association, and bundles (one sellable with a size choice, one sold out, one draft).
- Re-running adds only missing demo slugs; it preserves existing stock, admin edits, publication settings and product memberships.
- Demo artwork lives under `public/img/seed-merch/`; these are illustrative fixtures, not real storefront inventory.
