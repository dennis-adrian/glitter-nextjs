import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const testDatabaseName = testDatabaseUrl
  ? decodeURIComponent(new URL(testDatabaseUrl).pathname.slice(1))
  : "";
const canUseTestDatabase =
  !!testDatabaseUrl && /(^|[_-])(test|ci)([_-]|$)/i.test(testDatabaseName);

if (testDatabaseUrl && !canUseTestDatabase) {
  throw new Error(
    "TEST_DATABASE_URL must target a database whose name contains 'test' or 'ci'.",
  );
}

const migration = readFileSync(
  join(process.cwd(), "drizzle/0330_cultural_activities_landing_links.sql"),
  "utf8",
);
const PAGE_KEY = "live-acts-links-migration-test";

const client = canUseTestDatabase
  ? new Client({ connectionString: testDatabaseUrl })
  : null;
const describeDatabase = client ? describe : describe.skip;

describeDatabase("landing links to the old live acts URLs", () => {
  beforeAll(async () => {
    await client!.connect();
  });

  afterAll(async () => {
    await cleanUp();
    await client!.end();
  });

  async function cleanUp() {
    await client!.query(
      `DELETE FROM "landing_page_publications" WHERE "page_key" = $1`,
      [PAGE_KEY],
    );
    await client!.query(
      `DELETE FROM "landing_page_drafts" WHERE "page_key" = $1`,
      [PAGE_KEY],
    );
  }

  async function runMigration() {
    for (const statement of migration.split("--> statement-breakpoint"))
      await client!.query(statement);
  }

  function content(links: Array<{ label: string; href: string }>) {
    return JSON.stringify({
      footer: {
        description: "Mirá /presentaciones-en-vivo en nuestro escenario",
        communityLinks: links,
      },
    });
  }

  async function communityLinks(table: string) {
    const result = await client!.query<{
      content: { footer: { description: string; communityLinks: unknown } };
    }>(`SELECT "content" FROM "${table}" WHERE "page_key" = $1`, [PAGE_KEY]);
    return result.rows[0].content.footer;
  }

  it("repoints the draft and the publications, and is safe to re-run", async () => {
    await cleanUp();
    await client!.query(
      `INSERT INTO "landing_page_drafts" ("page_key", "content", "version") VALUES ($1, $2::jsonb, 1)`,
      [
        PAGE_KEY,
        content([
          {
            label: "Participá en nuestro escenario",
            href: "/presentaciones-en-vivo",
          },
          { label: "Voluntariado", href: "/voluntarios" },
        ]),
      ],
    );
    await client!.query(
      `INSERT INTO "landing_page_publications" ("page_key", "content", "source_draft_version") VALUES ($1, $2::jsonb, 1)`,
      [
        PAGE_KEY,
        content([{ label: "Subite al escenario", href: "/live-acts" }]),
      ],
    );

    await runMigration();
    await runMigration();

    const draft = await communityLinks("landing_page_drafts");
    expect(draft.communityLinks).toEqual([
      {
        label: "Participá con tu actividad cultural",
        href: "/actividades-culturales",
      },
      { label: "Voluntariado", href: "/voluntarios" },
    ]);
    // Only whole values are rewritten, never text that mentions the URL.
    expect(draft.description).toBe(
      "Mirá /presentaciones-en-vivo en nuestro escenario",
    );

    const publication = await communityLinks("landing_page_publications");
    // An edited label is kept; only its link moves.
    expect(publication.communityLinks).toEqual([
      { label: "Subite al escenario", href: "/actividades-culturales" },
    ]);
  });
});
