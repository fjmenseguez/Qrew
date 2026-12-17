ALTER TABLE "organization_holiday_calendars"
  ADD COLUMN IF NOT EXISTS "member_countries" TEXT[] NOT NULL DEFAULT '{}';

UPDATE "organization_holiday_calendars"
SET "member_countries" = CASE
  WHEN lower("name") LIKE '%peru%' OR lower("name") LIKE '%perú%' THEN ARRAY['PE']::text[]
  WHEN cardinality("countries") > 0 THEN "countries"
  ELSE ARRAY[]::text[]
END
WHERE cardinality("member_countries") = 0;

ALTER TABLE "talent_profiles" ADD COLUMN IF NOT EXISTS "country" TEXT;
ALTER TABLE "talent_profiles" ADD COLUMN IF NOT EXISTS "region" TEXT;

UPDATE "organization_holidays" SET "country" = '' WHERE "country" IS NULL;

ALTER TABLE "organization_holidays" ALTER COLUMN "country" SET DEFAULT '';
ALTER TABLE "organization_holidays" ALTER COLUMN "country" SET NOT NULL;

DROP INDEX IF EXISTS "organization_holidays_organization_id_date_name_key";

ALTER TABLE "organization_holidays" DROP CONSTRAINT IF EXISTS "organization_holidays_organization_id_date_name_key";

CREATE UNIQUE INDEX IF NOT EXISTS "organization_holidays_org_date_name_country_key"
  ON "organization_holidays"("organization_id", "date", "name", "country");
