CREATE TYPE "AvailabilityStatus" AS ENUM ('AVAILABLE', 'PARTIAL', 'ALLOCATED', 'BENCH', 'UNAVAILABLE');
CREATE TYPE "StaffingRequestStatus" AS ENUM ('OPEN', 'FULFILLED', 'CANCELLED');
CREATE TYPE "StaffingSourceType" AS ENUM ('MANUAL', 'OPPORTUNITY', 'JOB', 'PROJECT');
CREATE TYPE "StaffingPriority" AS ENUM ('REQUIRED', 'PREFERRED');
CREATE TYPE "AllocationStatus" AS ENUM ('ACTIVE', 'ENDED');

CREATE TABLE "talent_availabilities" (
    "talent_profile_id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "status" "AvailabilityStatus" NOT NULL DEFAULT 'AVAILABLE',
    "available_from" DATE,
    "available_percent" INTEGER NOT NULL DEFAULT 100,
    "bench_started_at" DATE,
    "notes" TEXT,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" UUID,

    CONSTRAINT "talent_availabilities_pkey" PRIMARY KEY ("talent_profile_id")
);

CREATE INDEX "talent_availabilities_organization_id_status_idx" ON "talent_availabilities"("organization_id", "status");

CREATE TABLE "staffing_requests" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "source_type" "StaffingSourceType" NOT NULL DEFAULT 'MANUAL',
    "source_id" UUID,
    "status" "StaffingRequestStatus" NOT NULL DEFAULT 'OPEN',
    "start_date" DATE,
    "end_date" DATE,
    "role_count" INTEGER NOT NULL DEFAULT 1,
    "allocation_percent" INTEGER NOT NULL DEFAULT 100,
    "location" TEXT,
    "timezone" TEXT,
    "seniority" TEXT,
    "english_level" TEXT,
    "budget_amount" INTEGER,
    "budget_currency" TEXT,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "staffing_requests_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "staffing_requests_organization_id_status_idx" ON "staffing_requests"("organization_id", "status");

CREATE TABLE "staffing_requirements" (
    "id" UUID NOT NULL,
    "request_id" UUID NOT NULL,
    "skill_id" UUID NOT NULL,
    "priority" "StaffingPriority" NOT NULL DEFAULT 'REQUIRED',
    "min_level" "SkillLevel",
    "min_years" INTEGER,
    "weight" INTEGER NOT NULL DEFAULT 10,

    CONSTRAINT "staffing_requirements_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "staffing_requirements_request_id_skill_id_key" ON "staffing_requirements"("request_id", "skill_id");
CREATE INDEX "staffing_requirements_skill_id_idx" ON "staffing_requirements"("skill_id");

CREATE TABLE "allocations" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "talent_profile_id" UUID NOT NULL,
    "request_id" UUID,
    "start_date" DATE NOT NULL,
    "end_date" DATE,
    "percent" INTEGER NOT NULL,
    "billing_rate" INTEGER,
    "cost_rate" INTEGER,
    "status" "AllocationStatus" NOT NULL DEFAULT 'ACTIVE',
    "override_overlap" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" UUID,

    CONSTRAINT "allocations_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "allocations_organization_id_status_idx" ON "allocations"("organization_id", "status");
CREATE INDEX "allocations_talent_profile_id_start_date_idx" ON "allocations"("talent_profile_id", "start_date");
CREATE INDEX "allocations_request_id_idx" ON "allocations"("request_id");

CREATE TABLE "organization_api_keys" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "secret_hash" TEXT NOT NULL,
    "role_id" UUID NOT NULL,
    "last_used_at" TIMESTAMPTZ(6),
    "expires_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID NOT NULL,

    CONSTRAINT "organization_api_keys_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "organization_api_keys_prefix_key" ON "organization_api_keys"("prefix");
CREATE INDEX "organization_api_keys_organization_id_idx" ON "organization_api_keys"("organization_id");

ALTER TABLE "talent_availabilities" ADD CONSTRAINT "talent_availabilities_talent_profile_id_fkey" FOREIGN KEY ("talent_profile_id") REFERENCES "talent_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "talent_availabilities" ADD CONSTRAINT "talent_availabilities_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "staffing_requests" ADD CONSTRAINT "staffing_requests_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "staffing_requirements" ADD CONSTRAINT "staffing_requirements_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "staffing_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "staffing_requirements" ADD CONSTRAINT "staffing_requirements_skill_id_fkey" FOREIGN KEY ("skill_id") REFERENCES "skills"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "allocations" ADD CONSTRAINT "allocations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "allocations" ADD CONSTRAINT "allocations_talent_profile_id_fkey" FOREIGN KEY ("talent_profile_id") REFERENCES "talent_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "allocations" ADD CONSTRAINT "allocations_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "staffing_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "organization_api_keys" ADD CONSTRAINT "organization_api_keys_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "organization_api_keys" ADD CONSTRAINT "organization_api_keys_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
