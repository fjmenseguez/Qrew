DROP TYPE IF EXISTS "TalentStatus";
CREATE TYPE "TalentStatus" AS ENUM ('ACTIVE', 'BENCH', 'LEAVE', 'TERMINATED');
CREATE TYPE "CareerGoalStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'ACHIEVED', 'DROPPED');
CREATE TYPE "CareerEventType" AS ENUM ('PROMOTION', 'ROLE_CHANGE', 'PLAN');
CREATE TYPE "PerformanceCycleStatus" AS ENUM ('DRAFT', 'OPEN', 'CLOSED');
CREATE TYPE "PerformanceReviewStatus" AS ENUM ('NOT_STARTED', 'SELF_REVIEW', 'MANAGER_REVIEW', 'CALIBRATION', 'COMPLETED');

CREATE TABLE "talent_profiles" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "user_id" UUID,
    "candidate_id" UUID,
    "placement_id" UUID,
    "first_name" TEXT NOT NULL,
    "last_name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "job_title" TEXT,
    "seniority" TEXT,
    "department" TEXT,
    "manager_user_id" UUID,
    "location" TEXT,
    "timezone" TEXT,
    "employment_type" "EmploymentType" NOT NULL DEFAULT 'FULL_TIME',
    "hire_date" DATE,
    "status" "TalentStatus" NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "talent_profiles_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "talent_profiles_placement_id_key" ON "talent_profiles"("placement_id");
CREATE INDEX "talent_profiles_organization_id_last_name_idx" ON "talent_profiles"("organization_id", "last_name");
CREATE INDEX "talent_profiles_organization_id_status_idx" ON "talent_profiles"("organization_id", "status");
CREATE INDEX "talent_profiles_candidate_id_idx" ON "talent_profiles"("candidate_id");

CREATE TABLE "talent_skills" (
    "id" UUID NOT NULL,
    "talent_profile_id" UUID NOT NULL,
    "skill_id" UUID NOT NULL,
    "level" "SkillLevel" NOT NULL DEFAULT 'INTERMEDIATE',
    "years" INTEGER,
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "verifier_user_id" UUID,
    "last_used" DATE,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "talent_skills_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "talent_skills_talent_profile_id_skill_id_key" ON "talent_skills"("talent_profile_id", "skill_id");
CREATE INDEX "talent_skills_skill_id_idx" ON "talent_skills"("skill_id");

CREATE TABLE "skill_assessments" (
    "id" UUID NOT NULL,
    "talent_skill_id" UUID NOT NULL,
    "self_score" INTEGER,
    "manager_score" INTEGER,
    "formal_score" INTEGER,
    "final_score" INTEGER,
    "notes" TEXT,
    "assessed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,

    CONSTRAINT "skill_assessments_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "skill_assessments_talent_skill_id_assessed_at_idx" ON "skill_assessments"("talent_skill_id", "assessed_at");

CREATE TABLE "certifications" (
    "id" UUID NOT NULL,
    "talent_profile_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "issuer" TEXT,
    "issued_at" DATE,
    "expires_at" DATE,
    "credential_url" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "certifications_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "certifications_talent_profile_id_idx" ON "certifications"("talent_profile_id");

CREATE TABLE "career_goals" (
    "id" UUID NOT NULL,
    "talent_profile_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "target_date" DATE,
    "status" "CareerGoalStatus" NOT NULL DEFAULT 'OPEN',
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" UUID,

    CONSTRAINT "career_goals_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "career_goals_talent_profile_id_idx" ON "career_goals"("talent_profile_id");

CREATE TABLE "career_events" (
    "id" UUID NOT NULL,
    "talent_profile_id" UUID NOT NULL,
    "type" "CareerEventType" NOT NULL,
    "title" TEXT NOT NULL,
    "occurred_at" DATE NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,

    CONSTRAINT "career_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "career_events_talent_profile_id_occurred_at_idx" ON "career_events"("talent_profile_id", "occurred_at");

CREATE TABLE "performance_cycles" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "period_start" DATE NOT NULL,
    "period_end" DATE NOT NULL,
    "status" "PerformanceCycleStatus" NOT NULL DEFAULT 'DRAFT',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" UUID,

    CONSTRAINT "performance_cycles_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "performance_cycles_organization_id_status_idx" ON "performance_cycles"("organization_id", "status");

CREATE TABLE "performance_reviews" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "cycle_id" UUID NOT NULL,
    "talent_profile_id" UUID NOT NULL,
    "self_review" TEXT,
    "manager_review" TEXT,
    "peer_feedback" TEXT,
    "goals" TEXT,
    "outcome" TEXT,
    "status" "PerformanceReviewStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" UUID,

    CONSTRAINT "performance_reviews_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "performance_reviews_cycle_id_talent_profile_id_key" ON "performance_reviews"("cycle_id", "talent_profile_id");
CREATE INDEX "performance_reviews_organization_id_idx" ON "performance_reviews"("organization_id");
CREATE INDEX "performance_reviews_talent_profile_id_idx" ON "performance_reviews"("talent_profile_id");

ALTER TABLE "talent_profiles" ADD CONSTRAINT "talent_profiles_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "talent_profiles" ADD CONSTRAINT "talent_profiles_candidate_id_fkey" FOREIGN KEY ("candidate_id") REFERENCES "candidates"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "talent_profiles" ADD CONSTRAINT "talent_profiles_placement_id_fkey" FOREIGN KEY ("placement_id") REFERENCES "placements"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "talent_skills" ADD CONSTRAINT "talent_skills_talent_profile_id_fkey" FOREIGN KEY ("talent_profile_id") REFERENCES "talent_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "talent_skills" ADD CONSTRAINT "talent_skills_skill_id_fkey" FOREIGN KEY ("skill_id") REFERENCES "skills"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "skill_assessments" ADD CONSTRAINT "skill_assessments_talent_skill_id_fkey" FOREIGN KEY ("talent_skill_id") REFERENCES "talent_skills"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "certifications" ADD CONSTRAINT "certifications_talent_profile_id_fkey" FOREIGN KEY ("talent_profile_id") REFERENCES "talent_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "career_goals" ADD CONSTRAINT "career_goals_talent_profile_id_fkey" FOREIGN KEY ("talent_profile_id") REFERENCES "talent_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "career_events" ADD CONSTRAINT "career_events_talent_profile_id_fkey" FOREIGN KEY ("talent_profile_id") REFERENCES "talent_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "performance_cycles" ADD CONSTRAINT "performance_cycles_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "performance_reviews" ADD CONSTRAINT "performance_reviews_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "performance_reviews" ADD CONSTRAINT "performance_reviews_cycle_id_fkey" FOREIGN KEY ("cycle_id") REFERENCES "performance_cycles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "performance_reviews" ADD CONSTRAINT "performance_reviews_talent_profile_id_fkey" FOREIGN KEY ("talent_profile_id") REFERENCES "talent_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
