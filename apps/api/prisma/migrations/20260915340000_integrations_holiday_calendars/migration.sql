-- CreateEnum
CREATE TYPE "IntegrationProvider" AS ENUM ('HUMAND', 'GOOGLE_SSO', 'DISTIBOT');

-- CreateTable
CREATE TABLE "organization_integrations" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "provider" "IntegrationProvider" NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "settings" JSONB NOT NULL DEFAULT '{}',
    "encrypted_secrets" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "updated_by" UUID,

    CONSTRAINT "organization_integrations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "organization_holiday_calendars" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "countries" TEXT[],
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "updated_by" UUID,

    CONSTRAINT "organization_holiday_calendars_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "talent_profiles" ADD COLUMN "holiday_calendar_id" UUID;
ALTER TABLE "talent_profiles" ADD COLUMN "timesheet_copy_last_week" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE UNIQUE INDEX "organization_integrations_organization_id_provider_key" ON "organization_integrations"("organization_id", "provider");

-- CreateIndex
CREATE UNIQUE INDEX "organization_holiday_calendars_organization_id_name_key" ON "organization_holiday_calendars"("organization_id", "name");

-- CreateIndex
CREATE INDEX "talent_profiles_holiday_calendar_id_idx" ON "talent_profiles"("holiday_calendar_id");

-- AddForeignKey
ALTER TABLE "organization_integrations" ADD CONSTRAINT "organization_integrations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization_holiday_calendars" ADD CONSTRAINT "organization_holiday_calendars_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "talent_profiles" ADD CONSTRAINT "talent_profiles_holiday_calendar_id_fkey" FOREIGN KEY ("holiday_calendar_id") REFERENCES "organization_holiday_calendars"("id") ON DELETE SET NULL ON UPDATE CASCADE;
