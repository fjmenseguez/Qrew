ALTER TABLE "accounts"
  ADD COLUMN IF NOT EXISTS "short_name" TEXT,
  ADD COLUMN IF NOT EXISTS "account_code" TEXT,
  ADD COLUMN IF NOT EXISTS "parent_account_id" UUID,
  ADD COLUMN IF NOT EXISTS "domain_name" TEXT,
  ADD COLUMN IF NOT EXISTS "phone" TEXT,
  ADD COLUMN IF NOT EXISTS "sales_region" TEXT,
  ADD COLUMN IF NOT EXISTS "account_type" TEXT,
  ADD COLUMN IF NOT EXISTS "client_status" TEXT,
  ADD COLUMN IF NOT EXISTS "billing_address" TEXT,
  ADD COLUMN IF NOT EXISTS "annual_revenue" DECIMAL(14,2),
  ADD COLUMN IF NOT EXISTS "employee_count" INTEGER,
  ADD COLUMN IF NOT EXISTS "competitor" TEXT,
  ADD COLUMN IF NOT EXISTS "resource_table_link" TEXT,
  ADD COLUMN IF NOT EXISTS "account_manager_user_id" UUID,
  ADD COLUMN IF NOT EXISTS "lead_channel" TEXT,
  ADD COLUMN IF NOT EXISTS "sdr_user_id" UUID,
  ADD COLUMN IF NOT EXISTS "prospecting_campaign" TEXT,
  ADD COLUMN IF NOT EXISTS "referring_employee" TEXT,
  ADD COLUMN IF NOT EXISTS "contract_admin" JSONB;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'accounts_parent_account_id_fkey'
  ) THEN
    ALTER TABLE "accounts"
      ADD CONSTRAINT "accounts_parent_account_id_fkey"
      FOREIGN KEY ("parent_account_id") REFERENCES "accounts"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
