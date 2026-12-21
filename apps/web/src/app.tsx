import { SpeedInsights } from '@vercel/speed-insights/react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppShell } from './layout/app-shell.js';
import { RequireSession } from './layout/require-session.js';
import { CandidateDetailPage } from './pages/candidate-detail.js';
import { CandidatesPage } from './pages/candidates.js';
import { DashboardPage } from './pages/dashboard.js';
import { JobDetailPage } from './pages/job-detail.js';
import { JobsPage } from './pages/jobs.js';
import { LoginPage } from './pages/login.js';
import { RegisterPage } from './pages/register.js';
import { ForgotPasswordPage } from './pages/forgot-password.js';
import { ResetPasswordPage } from './pages/reset-password.js';
import { VerifyEmailPage } from './pages/verify-email.js';
import { AcceptInvitePage } from './pages/accept-invite.js';
import { PublicCareersPage, PublicJobDetailPage } from './pages/public-careers.js';
import { InterviewsPage } from './pages/interviews.js';
import { OffersPage } from './pages/offers.js';
import { RecruitingBoardPage } from './pages/recruiting-board.js';
import { CrmAccountDetailPage } from './pages/crm-account-detail.js';
import { CrmAccountsPage } from './pages/crm-accounts.js';
import { CrmBoardPage } from './pages/crm-board.js';
import { CrmContactDetailPage } from './pages/crm-contact-detail.js';
import { CrmContactsPage } from './pages/crm-contacts.js';
import { CrmForecastPage } from './pages/crm-forecast.js';
import { CrmLayout } from './pages/crm-layout.js';
import { CrmLeadDetailPage } from './pages/crm-lead-detail.js';
import { CrmLeadsPage } from './pages/crm-leads.js';
import { CrmOpportunitiesPage } from './pages/crm-opportunities.js';
import { CrmOpportunityDetailPage } from './pages/crm-opportunity-detail.js';
import { CrmPipelinePage } from './pages/crm-pipeline.js';
import { RecruitingLayout } from './pages/recruiting-layout.js';
import { AnalyticsDashboardPage } from './pages/analytics-dashboard.js';
import { AnalyticsIndexRedirect, AnalyticsLayout } from './pages/analytics-layout.js';
import { AnalyticsReportsPage } from './pages/analytics-reports.js';
import { AnalyticsTimesheetsPage } from './pages/analytics-timesheets.js';
import { AutomationPage } from './pages/automation-page.js';
import { DeliveryLayout } from './pages/delivery-layout.js';
import { DeliveryProjectDetailPage } from './pages/delivery-project-detail.js';
import { DeliveryProjectsPage } from './pages/delivery-projects.js';
import { FinancePage } from './pages/finance-page.js';
import { MyProfilePage } from './pages/my-profile.js';
import { SettingsPage } from './pages/settings.js';
import { TimesheetDetailPage } from './pages/timesheet-detail.js';
import { TimesheetsPage } from './pages/timesheets-page.js';
import { StaffingAllocationsPage } from './pages/staffing-allocations.js';
import { StaffingBenchPage } from './pages/staffing-bench.js';
import { StaffingForecastPage } from './pages/staffing-forecast.js';
import { StaffingLayout } from './pages/staffing-layout.js';
import { StaffingRequestDetailPage } from './pages/staffing-request-detail.js';
import { StaffingRequestsPage } from './pages/staffing-requests.js';
import { TalentCycleDetailPage } from './pages/talent-cycle-detail.js';
import { TalentCyclesPage } from './pages/talent-cycles.js';
import { TalentLayout } from './pages/talent-layout.js';
import { TalentMatrixPage } from './pages/talent-matrix.js';
import { TalentPeoplePage } from './pages/talent-people.js';
import { TalentPersonDetailPage } from './pages/talent-person-detail.js';
import { UsersPage } from './pages/users.js';
import { ErrorLogsPage } from './pages/error-logs.js';

export function App() {
  const location = useLocation();

  return (
    <>
      <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/verify-email" element={<VerifyEmailPage />} />
      <Route path="/accept-invite" element={<AcceptInvitePage />} />
      <Route element={<RequireSession />}>
        <Route path="/careers/:slug" element={<PublicCareersPage />} />
        <Route path="/careers/:slug/jobs/:jobId" element={<PublicJobDetailPage />} />
      </Route>
      <Route element={<RequireSession />}>
        <Route element={<AppShell />}>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/profile" element={<MyProfilePage />} />
          <Route path="/users" element={<UsersPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/errors" element={<ErrorLogsPage />} />
          <Route path="/recruiting" element={<RecruitingLayout />}>
            <Route index element={<Navigate to="candidates" replace />} />
            <Route path="candidates" element={<CandidatesPage />} />
            <Route path="candidates/:id" element={<CandidateDetailPage />} />
            <Route path="jobs" element={<JobsPage />} />
            <Route path="jobs/:id" element={<JobDetailPage />} />
            <Route path="board" element={<RecruitingBoardPage />} />
            <Route path="interviews" element={<InterviewsPage />} />
            <Route path="offers" element={<OffersPage />} />
          </Route>
          <Route path="/crm" element={<CrmLayout />}>
            <Route index element={<Navigate to="accounts" replace />} />
            <Route path="accounts" element={<CrmAccountsPage />} />
            <Route path="accounts/:id" element={<CrmAccountDetailPage />} />
            <Route path="contacts" element={<CrmContactsPage />} />
            <Route path="contacts/:id" element={<CrmContactDetailPage />} />
            <Route path="leads" element={<CrmLeadsPage />} />
            <Route path="leads/:id" element={<CrmLeadDetailPage />} />
            <Route path="opportunities" element={<CrmOpportunitiesPage />} />
            <Route path="opportunities/:id" element={<CrmOpportunityDetailPage />} />
            <Route path="board" element={<CrmBoardPage />} />
            <Route path="pipeline" element={<CrmPipelinePage />} />
            <Route path="forecast" element={<CrmForecastPage />} />
          </Route>
          <Route path="/talent" element={<TalentLayout />}>
            <Route index element={<Navigate to="people" replace />} />
            <Route path="people" element={<TalentPeoplePage />} />
            <Route path="people/:id" element={<TalentPersonDetailPage />} />
            <Route path="matrix" element={<TalentMatrixPage />} />
            <Route path="cycles" element={<TalentCyclesPage />} />
            <Route path="cycles/:id" element={<TalentCycleDetailPage />} />
          </Route>
          <Route path="/staffing" element={<StaffingLayout />}>
            <Route index element={<Navigate to="requests" replace />} />
            <Route path="requests" element={<StaffingRequestsPage />} />
            <Route path="requests/:id" element={<StaffingRequestDetailPage />} />
            <Route path="allocations" element={<StaffingAllocationsPage />} />
            <Route path="bench" element={<StaffingBenchPage />} />
            <Route path="forecast" element={<StaffingForecastPage />} />
          </Route>
          <Route path="/delivery" element={<DeliveryLayout />}>
            <Route index element={<Navigate to="projects" replace />} />
            <Route path="projects" element={<DeliveryProjectsPage />} />
            <Route path="projects/:id" element={<DeliveryProjectDetailPage />} />
          </Route>
          <Route path="/timesheets" element={<TimesheetsPage />} />
          <Route path="/timesheets/:id" element={<TimesheetDetailPage />} />
          <Route path="/finance" element={<FinancePage />} />
          <Route path="/automation" element={<AutomationPage />} />
          <Route path="/analytics" element={<AnalyticsLayout />}>
            <Route index element={<AnalyticsIndexRedirect />} />
            <Route path="reports" element={<AnalyticsReportsPage />} />
            <Route path="timesheets" element={<AnalyticsTimesheetsPage />} />
            <Route path=":source" element={<AnalyticsDashboardPage />} />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <SpeedInsights route={location.pathname} />
    </>
  );
}
