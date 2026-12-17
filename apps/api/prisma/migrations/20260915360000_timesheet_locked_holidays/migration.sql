ALTER TABLE "timesheet_entries" ADD COLUMN IF NOT EXISTS "locked" BOOLEAN NOT NULL DEFAULT false;

UPDATE "timesheet_entries"
SET "locked" = true
WHERE "project_id" IS NULL
  AND lower(coalesce("description", '')) IN ('holiday');
