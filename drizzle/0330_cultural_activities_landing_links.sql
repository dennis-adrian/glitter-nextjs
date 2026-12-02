-- The landing page's stored content (the editor's draft and every published
-- snapshot) still links to the old live acts URLs. They redirect, but the
-- link should point at the page itself. Only exact link values are rewritten,
-- and the old default label only where it was never edited. Idempotent.
UPDATE "landing_page_drafts"
SET "content" = replace(replace(replace("content"::text,
	'"/presentaciones-en-vivo"', '"/actividades-culturales"'),
	'"/live-acts"', '"/actividades-culturales"'),
	'"Participá en nuestro escenario"', '"Participá con tu actividad cultural"')::jsonb
WHERE "content"::text LIKE '%"/presentaciones-en-vivo"%'
	OR "content"::text LIKE '%"/live-acts"%';--> statement-breakpoint
UPDATE "landing_page_publications"
SET "content" = replace(replace(replace("content"::text,
	'"/presentaciones-en-vivo"', '"/actividades-culturales"'),
	'"/live-acts"', '"/actividades-culturales"'),
	'"Participá en nuestro escenario"', '"Participá con tu actividad cultural"')::jsonb
WHERE "content"::text LIKE '%"/presentaciones-en-vivo"%'
	OR "content"::text LIKE '%"/live-acts"%';
