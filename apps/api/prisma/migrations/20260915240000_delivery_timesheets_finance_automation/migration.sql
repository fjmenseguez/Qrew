ALTER TABLE "allocations" ADD COLUMN "project_id" UUID;
CREATE INDEX "allocations_project_id_idx" ON "allocations"("project_id");

CREATE TYPE "DeliveryProjectStatus" AS ENUM ('PLANNED', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'CANCELLED');
CREATE TYPE "DeliveryBillingModel" AS ENUM ('TIME_AND_MATERIAL', 'FIXED_PRICE', 'RETAINER', 'INTERNAL');
CREATE TYPE "DeliveryMilestoneStatus" AS ENUM ('UPCOMING', 'IN_PROGRESS', 'DONE', 'AT_RISK', 'MISSED');
CREATE TYPE "DeliveryHealthLevel" AS ENUM ('GREEN', 'YELLOW', 'RED');
CREATE TYPE "TimesheetStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED');
CREATE TYPE "TimesheetDecisionAction" AS ENUM ('SUBMITTED', 'APPROVED', 'REJECTED');
CREATE TYPE "FinanceRateKind" AS ENUM ('COST', 'BILLING');
CREATE TYPE "FinanceRateScope" AS ENUM ('TALENT', 'PROJECT');
CREATE TYPE "AutomationTriggerType" AS ENUM ('ENTITY_CREATED', 'ENTITY_UPDATED', 'STATUS_CHANGED', 'DATE_REACHED', 'MANUAL');
CREATE TYPE "AutomationExecutionStatus" AS ENUM ('PENDING', 'RUNNING', 'SUCCEEDED', 'FAILED');

CREATE TABLE "delivery_projects" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "account_id" UUID,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "status" "DeliveryProjectStatus" NOT NULL DEFAULT 'PLANNED',
    "billing_model" "DeliveryBillingModel" NOT NULL DEFAULT 'TIME_AND_MATERIAL',
    "manager_name" TEXT,
    "start_date" DATE,
    "end_date" DATE,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(6),
    CONSTRAINT "delivery_projects_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "delivery_projects_organization_id_status_idx" ON "delivery_projects"("organization_id", "status");

CREATE TABLE "delivery_project_members" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "talent_profile_id" UUID,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'MEMBER',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    CONSTRAINT "delivery_project_members_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "delivery_project_members_project_id_idx" ON "delivery_project_members"("project_id");

CREATE TABLE "delivery_milestones" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "due_date" DATE,
    "owner_name" TEXT,
    "status" "DeliveryMilestoneStatus" NOT NULL DEFAULT 'UPCOMING',
    "description" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" UUID,
    CONSTRAINT "delivery_milestones_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "delivery_milestones_project_id_status_idx" ON "delivery_milestones"("project_id", "status");

CREATE TABLE "delivery_health_snapshots" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "captured_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "schedule" "DeliveryHealthLevel" NOT NULL,
    "budget" "DeliveryHealthLevel" NOT NULL,
    "team" "DeliveryHealthLevel" NOT NULL,
    "client" "DeliveryHealthLevel" NOT NULL,
    "scope" "DeliveryHealthLevel" NOT NULL,
    "delivery" "DeliveryHealthLevel" NOT NULL,
    "notes" TEXT,
    "created_by" UUID,
    CONSTRAINT "delivery_health_snapshots_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "delivery_health_snapshots_project_id_captured_at_idx" ON "delivery_health_snapshots"("project_id", "captured_at");

CREATE TABLE "timesheets" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "talent_profile_id" UUID NOT NULL,
    "period_start" DATE NOT NULL,
    "period_end" DATE NOT NULL,
    "status" "TimesheetStatus" NOT NULL DEFAULT 'DRAFT',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" UUID,
    CONSTRAINT "timesheets_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "timesheets_organization_id_talent_profile_id_period_start_key" ON "timesheets"("organization_id", "talent_profile_id", "period_start");
CREATE INDEX "timesheets_organization_id_status_idx" ON "timesheets"("organization_id", "status");

CREATE TABLE "timesheet_entries" (
    "id" UUID NOT NULL,
    "timesheet_id" UUID NOT NULL,
    "work_date" DATE NOT NULL,
    "project_id" UUID,
    "minutes" INTEGER NOT NULL,
    "description" TEXT,
    "billable" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "timesheet_entries_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "timesheet_entries_timesheet_id_idx" ON "timesheet_entries"("timesheet_id");

CREATE TABLE "timesheet_decisions" (
    "id" UUID NOT NULL,
    "timesheet_id" UUID NOT NULL,
    "action" "TimesheetDecisionAction" NOT NULL,
    "note" TEXT,
    "actor_user_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "timesheet_decisions_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "timesheet_decisions_timesheet_id_idx" ON "timesheet_decisions"("timesheet_id");

CREATE TABLE "finance_rates" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "scope_type" "FinanceRateScope" NOT NULL,
    "scope_id" UUID NOT NULL,
    "kind" "FinanceRateKind" NOT NULL,
    "amount_cents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "effective_from" DATE NOT NULL,
    "effective_to" DATE,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" UUID,
    CONSTRAINT "finance_rates_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "finance_rates_organization_id_scope_type_scope_id_idx" ON "finance_rates"("organization_id", "scope_type", "scope_id");

CREATE TABLE "automation_workflows" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "trigger_type" "AutomationTriggerType" NOT NULL,
    "trigger_entity" TEXT NOT NULL,
    "conditions" JSONB NOT NULL,
    "actions" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(6),
    CONSTRAINT "automation_workflows_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "automation_workflows_organization_id_enabled_idx" ON "automation_workflows"("organization_id", "enabled");

CREATE TABLE "automation_executions" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "workflow_id" UUID NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "status" "AutomationExecutionStatus" NOT NULL DEFAULT 'PENDING',
    "trigger_payload" JSONB NOT NULL,
    "error" TEXT,
    "attempt" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "automation_executions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "automation_executions_idempotency_key_key" ON "automation_executions"("idempotency_key");
CREATE INDEX "automation_executions_organization_id_status_idx" ON "automation_executions"("organization_id", "status");
CREATE INDEX "automation_executions_workflow_id_idx" ON "automation_executions"("workflow_id");

CREATE TABLE "automation_execution_steps" (
    "id" UUID NOT NULL,
    "execution_id" UUID NOT NULL,
    "action_index" INTEGER NOT NULL,
    "action_type" TEXT NOT NULL,
    "status" "AutomationExecutionStatus" NOT NULL,
    "error" TEXT,
    "started_at" TIMESTAMPTZ(6) NOT NULL,
    "finished_at" TIMESTAMPTZ(6),
    CONSTRAINT "automation_execution_steps_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "automation_execution_steps_execution_id_idx" ON "automation_execution_steps"("execution_id");

CREATE TABLE "automation_notifications" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "workflow_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "automation_notifications_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "automation_notifications_organization_id_created_at_idx" ON "automation_notifications"("organization_id", "created_at");

ALTER TABLE "delivery_projects" ADD CONSTRAINT "delivery_projects_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "delivery_projects" ADD CONSTRAINT "delivery_projects_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "delivery_project_members" ADD CONSTRAINT "delivery_project_members_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "delivery_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "delivery_project_members" ADD CONSTRAINT "delivery_project_members_talent_profile_id_fkey" FOREIGN KEY ("talent_profile_id") REFERENCES "talent_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "delivery_milestones" ADD CONSTRAINT "delivery_milestones_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "delivery_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "delivery_health_snapshots" ADD CONSTRAINT "delivery_health_snapshots_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "delivery_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "allocations" ADD CONSTRAINT "allocations_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "delivery_projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "timesheets" ADD CONSTRAINT "timesheets_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "timesheets" ADD CONSTRAINT "timesheets_talent_profile_id_fkey" FOREIGN KEY ("talent_profile_id") REFERENCES "talent_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "timesheet_entries" ADD CONSTRAINT "timesheet_entries_timesheet_id_fkey" FOREIGN KEY ("timesheet_id") REFERENCES "timesheets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "timesheet_entries" ADD CONSTRAINT "timesheet_entries_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "delivery_projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "timesheet_decisions" ADD CONSTRAINT "timesheet_decisions_timesheet_id_fkey" FOREIGN KEY ("timesheet_id") REFERENCES "timesheets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "finance_rates" ADD CONSTRAINT "finance_rates_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "automation_workflows" ADD CONSTRAINT "automation_workflows_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "automation_executions" ADD CONSTRAINT "automation_executions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "automation_executions" ADD CONSTRAINT "automation_executions_workflow_id_fkey" FOREIGN KEY ("workflow_id") REFERENCES "automation_workflows"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "automation_execution_steps" ADD CONSTRAINT "automation_execution_steps_execution_id_fkey" FOREIGN KEY ("execution_id") REFERENCES "automation_executions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "automation_notifications" ADD CONSTRAINT "automation_notifications_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
