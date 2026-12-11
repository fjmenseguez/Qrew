-- CreateEnum
CREATE TYPE "AnalyticsExportStatus" AS ENUM ('PENDING', 'COMPLETED', 'FAILED');

-- CreateTable
CREATE TABLE "analytics_saved_reports" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "filters" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "analytics_saved_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "analytics_export_jobs" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "source" TEXT NOT NULL,
    "status" "AnalyticsExportStatus" NOT NULL DEFAULT 'PENDING',
    "filename" TEXT NOT NULL,
    "csv_text" TEXT,
    "error" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "completed_at" TIMESTAMPTZ(6),

    CONSTRAINT "analytics_export_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "analytics_saved_reports_organization_id_source_idx" ON "analytics_saved_reports"("organization_id", "source");

-- CreateIndex
CREATE INDEX "analytics_export_jobs_organization_id_created_at_idx" ON "analytics_export_jobs"("organization_id", "created_at");

-- AddForeignKey
ALTER TABLE "analytics_saved_reports" ADD CONSTRAINT "analytics_saved_reports_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "analytics_export_jobs" ADD CONSTRAINT "analytics_export_jobs_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
