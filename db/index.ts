import * as schema from "@/db/schema";
import { attachDatabasePool } from "@vercel/functions";
import type { Logger } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import "@/app/lib/config";
import { installWriteGuard } from "@/db/write-guard";
import { getPostgresUrl } from "@/env";

/**
 * A blog share link's token is stored as issued rather than hashed, so that an
 * author can see and re-send their own link (db/schema.ts, `postShareLinks`).
 * This logger prints the params of every statement, which would otherwise put
 * a working link into the logs each time one is created or resolved — the one
 * way a stored token leaks without database access. Masked here, next to the
 * participant contact details this function already masks.
 */
const SHARE_TOKEN_RE = /^[0-9a-f]{64}$/;

/**
 * A push subscription's endpoint and keys let whoever holds our VAPID key show
 * text on that device as Glitter. Every string written to the table is
 * masked; reads never take them as params.
 */
const PUSH_SUBSCRIPTION_WRITE_RE =
  /^\s*(?:insert\s+into|update|delete\s+from)\s+"?push_subscriptions"?/i;

function redactQueryParams(query: string, params: unknown[]): unknown[] {
  if (PUSH_SUBSCRIPTION_WRITE_RE.test(query)) {
    return params.map((param) =>
      typeof param === "string" ? "[REDACTED_PUSH]" : param,
    );
  }

  if (/post_share_links/i.test(query)) {
    return params.map((param) =>
      typeof param === "string" && SHARE_TOKEN_RE.test(param)
        ? "[REDACTED_SHARE_TOKEN]"
        : param,
    );
  }

  // A volunteer application is a stranger's name, birth date, phones, email
  // and free text, and nothing in its params is worth reading in a log.
  // A cultural activity postulation (public form) is the same.
  if (/volunteer_applications|"live_acts"/i.test(query)) {
    return params.map((param) =>
      typeof param === "string" ? "[REDACTED_VOLUNTEER]" : param,
    );
  }

  // The same for an application to the Programa de Apadrinamiento, and for
  // the team's internal notes about it.
  if (/mentorship_application(s|_notes)/i.test(query)) {
    return params.map((param) =>
      typeof param === "string" ? "[REDACTED_MENTORSHIP]" : param,
    );
  }

  if (!/external_participants/i.test(query)) {
    return params;
  }

  return params.map((param) => {
    if (typeof param !== "string") {
      return param;
    }
    if (param.includes("@")) {
      return "[REDACTED_EMAIL]";
    }
    if (/^\+?[\d\s().-]{8,}$/.test(param)) {
      return "[REDACTED_PHONE]";
    }
    return param;
  });
}

const redactingLogger: Logger = {
  logQuery(query: string, params: unknown[]) {
    console.log({ query, params: redactQueryParams(query, params) });
  },
};

/**
 * Turbopack compiles this module once per server layer, so the build carries
 * two copies of it (`chunks/db_index_ts_*` for RSC, `chunks/ssr/db_index_ts_*`
 * for SSR). A plain module-level pool therefore becomes two pools in one Node
 * process, each opening up to `max` connections. Hanging it off `globalThis`
 * keeps both copies on a single set of connections.
 */
const globalForPool = globalThis as typeof globalThis & {
  __glitterPgPool?: Pool;
};

/**
 * Serverless multiplies whatever this is by the number of live instances, so a
 * generous per-instance pool exhausts the server's `max_connections` long
 * before it helps. Not lower than this: reservation writes hold a transaction's
 * connection while other reads run, and too tight a cap turns that into the
 * self-deadlock `full-table-service` and `feature-config-service` guard against.
 */
const DEFAULT_POOL_MAX = 5;

/**
 * No single instance may be able to exhaust the server by itself. The database
 * allows 100 connections, so a ceiling of 20 still leaves room for five
 * instances at the worst setting an operator can choose — and `Number` accepts
 * exponent and hex forms, so `1e3` would otherwise authorise a thousand
 * connections per instance and reproduce the outage this file exists to
 * prevent.
 */
const MAX_POOL_MAX = 20;

function poolMax(): number {
  const configured = Number(process.env.POSTGRES_POOL_MAX);

  // Integers only: pg admits clients while `length >= max`, so a fractional
  // value rounds *up* (2.5 yields 3). This knob exists to shed connections
  // under pressure, and quietly handing back more than asked for defeats it.
  if (!Number.isInteger(configured) || configured <= 0) {
    return DEFAULT_POOL_MAX;
  }

  // Clamped rather than dropped to the default: someone raising this during an
  // incident needs the largest safe value, not a silent reversion to a number
  // smaller than they started from.
  if (configured > MAX_POOL_MAX) {
    console.warn(
      `POSTGRES_POOL_MAX=${configured} exceeds the ${MAX_POOL_MAX} per-instance ceiling; using ${MAX_POOL_MAX}.`,
    );
    return MAX_POOL_MAX;
  }

  return configured;
}

/**
 * Bounds two separate waits, both armed with this same value: queueing for a
 * pooled connection, and establishing a brand-new TCP/TLS one. Neither covers
 * the transaction that follows, so it stacks with that work under
 * `vercel.json`'s 100s function cap — matching 100s here would let a request
 * burn the whole budget waiting and be killed the moment it acquires a
 * connection. Note the second arming: while the database is unreachable every
 * invocation spends the full budget before erroring rather than failing fast.
 */
const CONNECTION_TIMEOUT_MS = 75_000;

/**
 * A killed serverless function can leave its backend parked inside an open
 * transaction, still holding the reservation locks, until the socket is
 * reaped. Postgres ends such a session itself at this bound.
 *
 * Deliberately above the 100s function cap. Several transactions do await
 * network I/O while open — Resend in `festival_activites/actions.ts` and
 * `profile_tasks/actions.ts`, UploadThing in `products/scheduled-actions.ts` —
 * so a bound below the cap would tear down a live transaction mid-flight and
 * roll back writes whose side effects had already left the process. Above the
 * cap it can only ever reach a session whose function is already dead, which
 * is the only case it is meant to catch.
 */
const IDLE_IN_TRANSACTION_TIMEOUT_MS = 120_000;

/**
 * How long a released client may sit idle in the pool before pg closes it.
 * This is pg's own default, written out because `attachDatabasePool` below
 * reads it to decide how long to keep the instance awake after a request.
 */
const IDLE_TIMEOUT_MS = 10_000;

function createPool(): Pool {
  const created = new Pool({
    // Not `process.env.POSTGRES_URL` directly: `env.ts` also blesses the
    // four-part POSTGRES_USER/PASSWORD/HOST/DATABASE shape that local dev
    // uses, and pg would silently fall through to PGHOST defaults for it.
    connectionString: getPostgresUrl(),
    max: poolMax(),
    connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
    idleTimeoutMillis: IDLE_TIMEOUT_MS,
    // A first-class client field, not the raw libpq `options` string: pg
    // merges the parsed connection string *over* this config and copies every
    // search param, so an `options` in the URL would silently drop the bound.
    idle_in_transaction_session_timeout: IDLE_IN_TRANSACTION_TIMEOUT_MS,
  });

  // pg-pool re-attaches an idle listener to every parked client and that
  // listener ends in `pool.emit('error')`. Without a subscriber an
  // EventEmitter turns that into ERR_UNHANDLED_ERROR and takes the process
  // down, so a Railway restart or a socket reaped during the idle window
  // would kill the instance rather than retire one connection. Attached here
  // rather than beside the export so the second module layer, which reuses
  // the pool through the global, does not add a duplicate listener.
  created.on("error", (error) => {
    console.error("Postgres pool error (client discarded)", error);
  });

  // Fluid Compute suspends an instance between requests. Without this, idle
  // clients and their timers are frozen with it and wake up with sockets the
  // database or its proxy has long since dropped: the production logs show
  // "timeout exceeded when trying to connect" and "Connection terminated due
  // to connection timeout" firing a few hundred milliseconds into the first
  // request after an idle spell, far short of CONNECTION_TIMEOUT_MS. Vercel's
  // helper keeps the instance awake (waitUntil) until released clients pass
  // IDLE_TIMEOUT_MS and close, so the pool is empty when it suspends.
  // Attached before the write guard so the guard stays the outermost
  // `connect`, as its comments assume. Never fatal: if the helper refuses the
  // pool, the app runs exactly as it did before.
  try {
    attachDatabasePool(created);
  } catch (error) {
    console.error("attachDatabasePool failed; continuing without it", error);
  }

  // While an admin views the app as a participant, nothing is written
  // (docs/PLAN-impersonation.md §6.1). Every statement, `pool.query`
  // included, runs on a client this hands out, so one hook covers them all.
  // Installed here, with the pool, so both module copies share it.
  installWriteGuard(created);

  return created;
}

export const pool =
  globalForPool.__glitterPgPool ??
  (globalForPool.__glitterPgPool = createPool());

export const db = drizzle(pool, { schema, logger: redactingLogger });
