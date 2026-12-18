ALTER TABLE "talent_profiles"
  ADD COLUMN IF NOT EXISTS "hours_per_workday" INTEGER NOT NULL DEFAULT 8;
