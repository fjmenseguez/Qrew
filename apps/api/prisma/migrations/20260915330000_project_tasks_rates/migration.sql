ALTER TABLE "delivery_projects"
  ADD COLUMN IF NOT EXISTS "bill_rate" DECIMAL(12,2),
  ADD COLUMN IF NOT EXISTS "bill_rate_period" TEXT NOT NULL DEFAULT 'HOURLY',
  ADD COLUMN IF NOT EXISTS "currency" TEXT NOT NULL DEFAULT 'USD';

CREATE TABLE IF NOT EXISTS "delivery_project_tasks" (
  "id" UUID NOT NULL,
  "project_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "billable" BOOLEAN NOT NULL DEFAULT true,
  "bill_rate" DECIMAL(12,2),
  "pay_rate" DECIMAL(12,2),
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "delivery_project_tasks_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "delivery_project_tasks_project_id_idx"
  ON "delivery_project_tasks"("project_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'delivery_project_tasks_project_id_fkey'
  ) THEN
    ALTER TABLE "delivery_project_tasks"
      ADD CONSTRAINT "delivery_project_tasks_project_id_fkey"
      FOREIGN KEY ("project_id") REFERENCES "delivery_projects"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
