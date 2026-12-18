CREATE INDEX IF NOT EXISTS "talent_profiles_organization_id_email_idx"
  ON "talent_profiles"("organization_id", "email");

CREATE INDEX IF NOT EXISTS "talent_profiles_organization_id_user_id_idx"
  ON "talent_profiles"("organization_id", "user_id");

CREATE INDEX IF NOT EXISTS "timesheet_entries_work_date_idx"
  ON "timesheet_entries"("work_date");

CREATE INDEX IF NOT EXISTS "timesheet_entries_project_id_idx"
  ON "timesheet_entries"("project_id");
