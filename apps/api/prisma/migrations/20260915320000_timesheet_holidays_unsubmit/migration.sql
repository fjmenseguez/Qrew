ALTER TYPE "TimesheetDecisionAction" ADD VALUE IF NOT EXISTS 'UNSUBMITTED';
ALTER TYPE "TimesheetDecisionAction" ADD VALUE IF NOT EXISTS 'ADMIN_EDITED';

CREATE TABLE IF NOT EXISTS "organization_holidays" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "date" DATE NOT NULL,
  "name" TEXT NOT NULL,
  "country" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_by" UUID,
  CONSTRAINT "organization_holidays_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "organization_holidays_organization_id_date_name_key"
  ON "organization_holidays"("organization_id", "date", "name");

CREATE INDEX IF NOT EXISTS "organization_holidays_organization_id_date_idx"
  ON "organization_holidays"("organization_id", "date");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'organization_holidays_organization_id_fkey'
  ) THEN
    ALTER TABLE "organization_holidays"
      ADD CONSTRAINT "organization_holidays_organization_id_fkey"
      FOREIGN KEY ("organization_id") REFERENCES "organizations"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
