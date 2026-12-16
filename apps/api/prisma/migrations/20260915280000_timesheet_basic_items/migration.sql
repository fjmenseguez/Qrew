-- Add configurable basic timesheet items per organization
ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "timesheet_basic_items" JSONB;
