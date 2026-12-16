-- Add monthly hours capacity, client bill rate, currency, and salary fields to talent_profiles
ALTER TABLE "talent_profiles"
  ADD COLUMN IF NOT EXISTS "monthly_hours_capacity" INTEGER NOT NULL DEFAULT 160,
  ADD COLUMN IF NOT EXISTS "client_bill_rate" DECIMAL(12, 2),
  ADD COLUMN IF NOT EXISTS "currency" TEXT NOT NULL DEFAULT 'USD',
  ADD COLUMN IF NOT EXISTS "salary_amount" DECIMAL(12, 2),
  ADD COLUMN IF NOT EXISTS "salary_period" TEXT NOT NULL DEFAULT 'MONTHLY';
