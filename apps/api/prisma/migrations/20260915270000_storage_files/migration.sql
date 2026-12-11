-- CreateEnum
CREATE TYPE "StorageProvider" AS ENUM ('S3', 'AZURE_BLOB', 'GOOGLE_DRIVE');

-- AlterTable
ALTER TABLE "candidate_resumes" ADD COLUMN     "sha256" VARCHAR(64),
ADD COLUMN     "size_bytes" INTEGER,
ADD COLUMN     "storage_key" TEXT,
ADD COLUMN     "storage_provider" "StorageProvider";

-- CreateTable
CREATE TABLE "organization_storage_configs" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "provider" "StorageProvider" NOT NULL,
    "settings" JSONB NOT NULL,
    "encrypted_secrets" TEXT NOT NULL,
    "last_tested_at" TIMESTAMPTZ(6),
    "last_test_ok" BOOLEAN,
    "last_test_error" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "updated_by" UUID,

    CONSTRAINT "organization_storage_configs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "organization_storage_configs_organization_id_key" ON "organization_storage_configs"("organization_id");

-- AddForeignKey
ALTER TABLE "organization_storage_configs" ADD CONSTRAINT "organization_storage_configs_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
