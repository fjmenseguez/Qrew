ALTER TABLE "accounts" ADD COLUMN IF NOT EXISTS "external_id" TEXT;
ALTER TABLE "delivery_projects" ADD COLUMN IF NOT EXISTS "external_id" TEXT;
ALTER TABLE "allocations" ADD COLUMN IF NOT EXISTS "external_id" TEXT;
ALTER TABLE "timesheet_entries" ADD COLUMN IF NOT EXISTS "external_id" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "accounts_organization_id_external_id_key"
  ON "accounts"("organization_id", "external_id");
CREATE UNIQUE INDEX IF NOT EXISTS "delivery_projects_organization_id_external_id_key"
  ON "delivery_projects"("organization_id", "external_id");
CREATE UNIQUE INDEX IF NOT EXISTS "allocations_organization_id_external_id_key"
  ON "allocations"("organization_id", "external_id");
CREATE UNIQUE INDEX IF NOT EXISTS "timesheet_entries_external_id_key"
  ON "timesheet_entries"("external_id");
