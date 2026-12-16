-- Add public careers publishing fields to jobs
ALTER TABLE "jobs"
  ADD COLUMN IF NOT EXISTS "is_published" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "published_at" TIMESTAMPTZ(6);
