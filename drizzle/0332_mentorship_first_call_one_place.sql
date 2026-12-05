-- The first round of the Programa de Apadrinamiento takes one mentee, not
-- two. Rounds are created by scripts/create-mentorship-call.ts (or by hand),
-- so the row may or may not exist: where it does and still says two, it now
-- says one. A round someone already changed to another number is left alone.
UPDATE "mentorship_calls"
SET "places" = 1, "updated_at" = now()
WHERE "title" = 'Programa de Apadrinamiento 2027' AND "places" = 2;
