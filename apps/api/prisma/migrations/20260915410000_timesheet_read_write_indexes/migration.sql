CREATE INDEX IF NOT EXISTS "timesheets_organization_id_period_start_period_end_idx"
  ON "timesheets"("organization_id", "period_start", "period_end");

CREATE INDEX IF NOT EXISTS "timesheet_entries_timesheet_id_work_date_idx"
  ON "timesheet_entries"("timesheet_id", "work_date");
