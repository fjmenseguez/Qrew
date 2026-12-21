import type {
  AiGatewayStatus,
  ApiErrorBody,
  ApiSuccess,
  AuditRecord,
  AuthProviderStatus,
  AuthSession,
  MyProfileRecord,
  GlobalSearchResult,
  InvitationPreview,
  PublicCareersJob,
  PublicCareersResponse,
  HolidayCalendarRecord,
  HumandImportResult,
  HumandSyncResult,
  TargetRecruitInspectResult,
  TargetRecruitSyncResult,
  IntegrationProviderKey,
  IntegrationRecord,
  IntegrationSaveInput,
  IntegrationTestResult,
  OrganizationHolidayRecord,
  TimesheetMonthGrid,
  TimesheetMonthSummary,
  TimesheetOptions,
  TimesheetQuickWeekResult,
  RegisterInput,
  StorageConfigInput,
  StorageConfigRecord,
  StorageTestResult,
  AccountRecord,
  AccountSummaryResponse,
  CandidateListItem,
  CandidateRecord,
  ContactRecord,
  CrmActivityRecord,
  ForecastRecord,
  HealthPayload,
  JobListItem,
  InterviewRecord,
  InterviewTemplateRecord,
  JobRecord,
  LeadConversionRecord,
  LeadRecord,
  MemberRecord,
  ModuleEntitlement,
  FeatureEntitlement,
  OfferRecord,
  OpportunityRecord,
  OpportunityStageRecord,
  OrganizationProfile,
  Pagination,
  PerformanceCycleRecord,
  PerformanceReviewRecord,
  PipelineStageRecord,
  PlacementRecord,
  SavedViewRecord,
  AllocationRecord,
  AutomationExecutionRecord,
  AutomationSnapshot,
  AutomationWorkflowListItem,
  AutomationWorkflowRecord,
  ApiKeyCreatedRecord,
  ApiKeyRecord,
  AvailabilityRecord,
  BenchRecord,
  DeliveryProjectListItem,
  DeliveryProjectRecord,
  ErrorLogRecord,
  DeliverySnapshot,
  FinanceForecastBucket,
  FinanceRateRecord,
  FinanceSnapshot,
  StaffingForecastBucket,
  StaffingMatchRecord,
  StaffingRequestListItem,
  StaffingRequestRecord,
  StaffingSnapshot,
  SubmissionRecord,
  TalentListItem,
  TalentMatrixRecord,
  TalentRecord,
  TalentSnapshot,
  TimesheetListItem,
  TimesheetRecord,
  TimesheetHoursReport,
  TimesheetMonthView,
  TimesheetSnapshot,
  AnalyticsDashboard,
  AnalyticsExportDownload,
  AnalyticsExportRecord,
  AnalyticsMetricDefinition,
  AnalyticsSavedReportRecord,
  AnalyticsSnapshot,
} from '@qrew/types';

export class ApiClientError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status: number,
    readonly requestId: string,
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

export function createApiClient(baseUrl: string) {
  const root = baseUrl.replace(/\/$/, '');

  async function requestEnvelope<T>(path: string, init?: RequestInit) {
    const headers = new Headers(init?.headers);
    // FormData must keep the browser-generated multipart boundary.
    if (init?.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const response = await fetch(`${root}${path}`, {
      credentials: 'include',
      ...init,
      headers,
    });
    const body: unknown = await response.json().catch(() => null);

    if (!response.ok) {
      const errorBody = body as ApiErrorBody | null;
      throw new ApiClientError(
        errorBody?.error.message ?? 'Request failed',
        errorBody?.error.code ?? 'INTERNAL_ERROR',
        response.status,
        errorBody?.error.requestId ?? '',
      );
    }

    return body as ApiSuccess<T> & { pagination?: Pagination };
  }

  async function request<T>(path: string, init?: RequestInit): Promise<T> {
    const body = await requestEnvelope<T>(path, init);
    return body.data;
  }

  function query(params: Record<string, string | undefined>) {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value) {
        search.set(key, value);
      }
    }
    const encoded = search.toString();
    return encoded ? `?${encoded}` : '';
  }

  return {
    health: () => request<HealthPayload>('/health'),
    ready: () => request<HealthPayload>('/health/ready'),
    providers: () => request<AuthProviderStatus>('/auth/providers'),
    oauthStartPath: (provider: 'google' | 'microsoft') => `${root}/auth/oauth/${provider}`,
    login: (email: string, password: string) =>
      request<AuthSession>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      }),
    register: (body: RegisterInput) =>
      request<AuthSession>('/auth/register', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    forgotPassword: (email: string) =>
      request<{ ok: boolean }>('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      }),
    resetPassword: (token: string, password: string) =>
      request<{ ok: boolean }>('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, password }),
      }),
    verifyEmail: (token: string) =>
      request<{ ok: boolean }>('/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ token }),
      }),
    resendVerification: () =>
      request<{ ok: boolean }>('/auth/verify-email/resend', {
        method: 'POST',
      }),
    previewInvitation: (token: string) =>
      request<InvitationPreview>(`/auth/invitations/preview${query({ token })}`),
    acceptInvitation: (token: string, name: string, password: string) =>
      request<AuthSession>('/auth/invitations/accept', {
        method: 'POST',
        body: JSON.stringify({ token, name, password }),
      }),
    logout: () => request<{ ok: boolean }>('/auth/logout', { method: 'POST' }),
    me: () => request<AuthSession>('/auth/me'),
    myProfile: () => request<MyProfileRecord>('/auth/profile'),
    organization: () => request<OrganizationProfile>('/organization'),
    updateOrganization: (patch: Partial<OrganizationProfile>) =>
      request<OrganizationProfile>('/organization', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }),
    members: (params: { q?: string; status?: string; page?: string; pageSize?: string } = {}) =>
      requestEnvelope<MemberRecord[]>(`/organization/members${query(params)}`),
    invite: (email: string, roleKey: string) =>
      request<{ id: string; email: string; token?: string; expiresAt: string }>(
        '/organization/invitations',
        { method: 'POST', body: JSON.stringify({ email, roleKey }) },
      ),
    modules: () => request<ModuleEntitlement[]>('/organization/modules'),
    setModule: (key: string, enabled: boolean) =>
      request<ModuleEntitlement[]>(`/organization/modules/${key}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled }),
      }),
    features: () => request<FeatureEntitlement[]>('/organization/features'),
    setFeature: (key: string, enabled: boolean) =>
      request<FeatureEntitlement[]>(`/organization/features/${encodeURIComponent(key)}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled }),
      }),
    audit: () => request<AuditRecord[]>('/organization/audit'),
    listErrorLogs: (params: { q?: string; section?: string; page?: string; pageSize?: string } = {}) =>
      requestEnvelope<ErrorLogRecord[]>(`/error-logs${query(params)}`),
    listApiKeys: () => request<ApiKeyRecord[]>('/organization/api-keys'),
    createApiKey: (body: { name: string; roleKey?: string; expiresAt?: string }) =>
      request<ApiKeyCreatedRecord>('/organization/api-keys', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    revokeApiKey: (id: string) =>
      request<ApiKeyRecord>(`/organization/api-keys/${id}`, { method: 'DELETE' }),
    recruitingPing: () => request<{ ok: boolean; module: string }>('/recruiting/ping'),
    listCandidates: (params: { q?: string; status?: string; page?: string; pageSize?: string } = {}) =>
      requestEnvelope<CandidateListItem[]>(`/recruiting/candidates${query(params)}`),
    createCandidate: (body: Record<string, unknown>) =>
      request<CandidateRecord>('/recruiting/candidates', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    importCandidate: (body: Record<string, unknown>) =>
      request<CandidateRecord>('/recruiting/candidates/import', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    getCandidate: (id: string) => request<CandidateRecord>(`/recruiting/candidates/${id}`),
    updateCandidate: (id: string, body: Record<string, unknown>) =>
      request<CandidateRecord>(`/recruiting/candidates/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),
    archiveCandidate: (id: string) =>
      request<{ ok: boolean }>(`/recruiting/candidates/${id}`, { method: 'DELETE' }),
    addExperience: (id: string, body: Record<string, unknown>) =>
      request<CandidateRecord>(`/recruiting/candidates/${id}/experiences`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    removeExperience: (id: string, experienceId: string) =>
      request<CandidateRecord>(`/recruiting/candidates/${id}/experiences/${experienceId}`, {
        method: 'DELETE',
      }),
    addEducation: (id: string, body: Record<string, unknown>) =>
      request<CandidateRecord>(`/recruiting/candidates/${id}/education`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    removeEducation: (id: string, educationId: string) =>
      request<CandidateRecord>(`/recruiting/candidates/${id}/education/${educationId}`, {
        method: 'DELETE',
      }),
    addCandidateSkill: (id: string, body: Record<string, unknown>) =>
      request<CandidateRecord>(`/recruiting/candidates/${id}/skills`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    removeCandidateSkill: (id: string, skillId: string) =>
      request<CandidateRecord>(`/recruiting/candidates/${id}/skills/${skillId}`, {
        method: 'DELETE',
      }),
    getStorageConfig: () => request<StorageConfigRecord | null>('/storage/config'),
    saveStorageConfig: (body: StorageConfigInput) =>
      request<StorageConfigRecord>('/storage/config', { method: 'PUT', body: JSON.stringify(body) }),
    removeStorageConfig: () => request<{ removed: boolean }>('/storage/config', { method: 'DELETE' }),
    testStorageConfig: () => request<StorageTestResult>('/storage/config/test', { method: 'POST' }),
    listIntegrations: () => request<IntegrationRecord[]>('/integrations'),
    saveIntegration: (body: IntegrationSaveInput) =>
      request<IntegrationRecord>('/integrations', {
        method: 'PUT',
        body: JSON.stringify(body),
      }),
    testIntegration: (provider: IntegrationProviderKey) =>
      request<IntegrationTestResult>(`/integrations/${provider}/test`, { method: 'POST' }),
    syncHumand: (body: { search?: string } = {}) =>
      request<HumandSyncResult>('/integrations/HUMAND/sync', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    syncTargetRecruit: (body: {
      reset?: boolean;
      enqueue?: boolean;
      steps?: Array<'accounts' | 'jobs' | 'applicants' | 'allocations' | 'hours'>;
    } = {}) =>
      request<TargetRecruitSyncResult>('/integrations/TARGET_RECRUIT/sync', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    targetRecruitProgress: () => request<TargetRecruitSyncResult>('/integrations/TARGET_RECRUIT/progress'),
    inspectTargetRecruit: () =>
      request<TargetRecruitInspectResult>('/integrations/TARGET_RECRUIT/inspect', {
        method: 'POST',
        body: JSON.stringify({}),
      }),
    uploadResumeFile: (candidateId: string, file: File, isPrimary = false) => {
      const form = new FormData();
      form.append('file', file);
      form.append('isPrimary', String(isPrimary));
      return request<CandidateRecord>(`/recruiting/candidates/${candidateId}/resumes/file`, {
        method: 'POST',
        body: form,
      });
    },
    resumeFileUrl: (candidateId: string, resumeId: string) =>
      `${root}/recruiting/candidates/${candidateId}/resumes/${resumeId}/file`,
    addResume: (id: string, body: Record<string, unknown>) =>
      request<CandidateRecord>(`/recruiting/candidates/${id}/resumes`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    listJobs: (params: { q?: string; status?: string; accountId?: string; page?: string; pageSize?: string } = {}) =>
      requestEnvelope<JobListItem[]>(`/recruiting/jobs${query(params)}`),
    createJob: (body: Record<string, unknown>) =>
      request<JobRecord>('/recruiting/jobs', { method: 'POST', body: JSON.stringify(body) }),
    getJob: (id: string) => request<JobRecord>(`/recruiting/jobs/${id}`),
    updateJob: (id: string, body: Record<string, unknown>) =>
      request<JobRecord>(`/recruiting/jobs/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),
    archiveJob: (id: string) => request<{ ok: boolean }>(`/recruiting/jobs/${id}`, { method: 'DELETE' }),
    addJobRequirement: (id: string, body: Record<string, unknown>) =>
      request<JobRecord>(`/recruiting/jobs/${id}/requirements`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    removeJobRequirement: (id: string, requirementId: string) =>
      request<JobRecord>(`/recruiting/jobs/${id}/requirements/${requirementId}`, {
        method: 'DELETE',
      }),
    listPipeline: () => request<PipelineStageRecord[]>('/recruiting/pipeline'),
    listSubmissions: (jobId?: string) =>
      request<SubmissionRecord[]>(`/recruiting/submissions${query({ jobId })}`),
    createSubmission: (body: { candidateId: string; jobId: string }) =>
      request<SubmissionRecord>('/recruiting/submissions', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    moveSubmission: (id: string, stageKey: string) =>
      request<SubmissionRecord>(`/recruiting/submissions/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ stageKey }),
      }),
    listViews: () => request<SavedViewRecord[]>('/recruiting/views'),
    createView: (body: { name: string; filters: { q?: string; status?: string } }) =>
      request<SavedViewRecord>('/recruiting/views', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    deleteView: (id: string) => request<{ ok: boolean }>(`/recruiting/views/${id}`, { method: 'DELETE' }),
    listInterviewTemplates: () => request<InterviewTemplateRecord[]>('/recruiting/interview-templates'),
    createInterviewTemplate: (body: Record<string, unknown>) =>
      request<InterviewTemplateRecord>('/recruiting/interview-templates', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    listInterviews: () => request<InterviewRecord[]>('/recruiting/interviews'),
    createInterview: (body: Record<string, unknown>) =>
      request<InterviewRecord>('/recruiting/interviews', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    getInterview: (id: string) => request<InterviewRecord>(`/recruiting/interviews/${id}`),
    updateInterview: (id: string, body: Record<string, unknown>) =>
      request<InterviewRecord>(`/recruiting/interviews/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),
    completeInterview: (id: string) =>
      request<InterviewRecord>(`/recruiting/interviews/${id}/complete`, { method: 'POST' }),
    addInterviewFeedback: (id: string, body: Record<string, unknown>) =>
      request<InterviewRecord>(`/recruiting/interviews/${id}/feedback`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    listOffers: () => request<OfferRecord[]>('/recruiting/offers'),
    createOffer: (body: Record<string, unknown>) =>
      request<OfferRecord>('/recruiting/offers', { method: 'POST', body: JSON.stringify(body) }),
    getOffer: (id: string) => request<OfferRecord>(`/recruiting/offers/${id}`),
    updateOffer: (id: string, body: Record<string, unknown>) =>
      request<OfferRecord>(`/recruiting/offers/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),
    transitionOffer: (id: string, status: string) =>
      request<OfferRecord>(`/recruiting/offers/${id}/transition`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      }),
    listPlacements: () => request<PlacementRecord[]>('/recruiting/placements'),
    getPlacement: (id: string) => request<PlacementRecord>(`/recruiting/placements/${id}`),
    listCrmPipeline: () => request<OpportunityStageRecord[]>('/crm/pipeline'),
    replaceCrmPipeline: (stages: Array<{ key: string; name: string; rail?: string; outcome?: string }>) =>
      request<OpportunityStageRecord[]>('/crm/pipeline', {
        method: 'PUT',
        body: JSON.stringify({ stages }),
      }),
    forecast: () => request<ForecastRecord>('/crm/forecast'),
    listAccounts: (params: { q?: string; status?: string; page?: string; pageSize?: string } = {}) =>
      requestEnvelope<AccountRecord[]>(`/crm/accounts${query(params)}`),
    createAccount: (body: Record<string, unknown>) =>
      request<AccountRecord>('/crm/accounts', { method: 'POST', body: JSON.stringify(body) }),
    getAccount: (id: string) => request<AccountRecord>(`/crm/accounts/${id}`),
    getAccountSummary: (id: string) => request<AccountSummaryResponse>(`/crm/accounts/${id}/summary`),
    updateAccount: (id: string, body: Record<string, unknown>) =>
      request<AccountRecord>(`/crm/accounts/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
    archiveAccount: (id: string) => request<{ ok: boolean }>(`/crm/accounts/${id}`, { method: 'DELETE' }),
    listContacts: (params: { q?: string; accountId?: string; page?: string; pageSize?: string } = {}) =>
      requestEnvelope<ContactRecord[]>(`/crm/contacts${query(params)}`),
    createContact: (body: Record<string, unknown>) =>
      request<ContactRecord>('/crm/contacts', { method: 'POST', body: JSON.stringify(body) }),
    getContact: (id: string) => request<ContactRecord>(`/crm/contacts/${id}`),
    updateContact: (id: string, body: Record<string, unknown>) =>
      request<ContactRecord>(`/crm/contacts/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
    archiveContact: (id: string) => request<{ ok: boolean }>(`/crm/contacts/${id}`, { method: 'DELETE' }),
    listLeads: (params: { q?: string; status?: string; page?: string; pageSize?: string } = {}) =>
      requestEnvelope<LeadRecord[]>(`/crm/leads${query(params)}`),
    createLead: (body: Record<string, unknown>) =>
      request<LeadRecord>('/crm/leads', { method: 'POST', body: JSON.stringify(body) }),
    getLead: (id: string) => request<LeadRecord>(`/crm/leads/${id}`),
    updateLead: (id: string, body: Record<string, unknown>) =>
      request<LeadRecord>(`/crm/leads/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
    moveLead: (id: string, status: string) =>
      request<LeadRecord>(`/crm/leads/${id}/status`, { method: 'POST', body: JSON.stringify({ status }) }),
    convertLead: (id: string, body: Record<string, unknown> = {}) =>
      request<LeadConversionRecord>(`/crm/leads/${id}/convert`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    listOpportunities: (params: {
      q?: string;
      accountId?: string;
      stageKey?: string;
      page?: string;
      pageSize?: string;
    } = {}) => requestEnvelope<OpportunityRecord[]>(`/crm/opportunities${query(params)}`),
    createOpportunity: (body: Record<string, unknown>) =>
      request<OpportunityRecord>('/crm/opportunities', { method: 'POST', body: JSON.stringify(body) }),
    getOpportunity: (id: string) => request<OpportunityRecord>(`/crm/opportunities/${id}`),
    updateOpportunity: (id: string, body: Record<string, unknown>) =>
      request<OpportunityRecord>(`/crm/opportunities/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),
    moveOpportunity: (id: string, stageKey: string, lossReason?: string) =>
      request<OpportunityRecord>(`/crm/opportunities/${id}/stage`, {
        method: 'PATCH',
        body: JSON.stringify({ stageKey, lossReason }),
      }),
    listCrmActivities: (subjectType: string, subjectId: string) =>
      request<CrmActivityRecord[]>(`/crm/activities${query({ subjectType, subjectId })}`),
    createCrmActivity: (body: Record<string, unknown>) =>
      request<CrmActivityRecord>('/crm/activities', { method: 'POST', body: JSON.stringify(body) }),
    completeCrmActivity: (id: string) =>
      request<CrmActivityRecord>(`/crm/activities/${id}/complete`, { method: 'POST' }),
    talentSnapshot: () => request<TalentSnapshot>('/talent/snapshot'),
    listTalent: (
      params: {
        q?: string;
        status?: string;
        department?: string;
        employmentType?: string;
        location?: string;
        page?: string;
        pageSize?: string;
      } = {},
    ) => requestEnvelope<TalentListItem[]>(`/talent/people${query(params)}`),
    createTalent: (body: Record<string, unknown>) =>
      request<TalentRecord>('/talent/people', { method: 'POST', body: JSON.stringify(body) }),
    getTalent: (id: string) => request<TalentRecord>(`/talent/people/${id}`),
    updateTalent: (id: string, body: Record<string, unknown>) =>
      request<TalentRecord>(`/talent/people/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
    archiveTalent: (id: string) => request<{ ok: boolean }>(`/talent/people/${id}`, { method: 'DELETE' }),
    addTalentSkill: (id: string, body: Record<string, unknown>) =>
      request<TalentRecord>(`/talent/people/${id}/skills`, { method: 'POST', body: JSON.stringify(body) }),
    updateTalentSkill: (id: string, skillId: string, body: Record<string, unknown>) =>
      request<TalentRecord>(`/talent/people/${id}/skills/${skillId}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),
    removeTalentSkill: (id: string, skillId: string) =>
      request<TalentRecord>(`/talent/people/${id}/skills/${skillId}`, { method: 'DELETE' }),
    addTalentAssessment: (id: string, skillId: string, body: Record<string, unknown>) =>
      request<TalentRecord>(`/talent/people/${id}/skills/${skillId}/assessments`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    addCertification: (id: string, body: Record<string, unknown>) =>
      request<TalentRecord>(`/talent/people/${id}/certifications`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    archiveCertification: (id: string, certificationId: string) =>
      request<TalentRecord>(`/talent/people/${id}/certifications/${certificationId}`, { method: 'DELETE' }),
    addCareerGoal: (id: string, body: Record<string, unknown>) =>
      request<TalentRecord>(`/talent/people/${id}/goals`, { method: 'POST', body: JSON.stringify(body) }),
    updateCareerGoal: (id: string, goalId: string, body: Record<string, unknown>) =>
      request<TalentRecord>(`/talent/people/${id}/goals/${goalId}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),
    addCareerEvent: (id: string, body: Record<string, unknown>) =>
      request<TalentRecord>(`/talent/people/${id}/events`, { method: 'POST', body: JSON.stringify(body) }),
    talentMatrix: (department?: string) =>
      request<TalentMatrixRecord>(`/talent/matrix${query({ department })}`),
    listCycles: () => request<PerformanceCycleRecord[]>('/talent/cycles'),
    createCycle: (body: Record<string, unknown>) =>
      request<PerformanceCycleRecord>('/talent/cycles', { method: 'POST', body: JSON.stringify(body) }),
    getCycle: (id: string) =>
      request<PerformanceCycleRecord & { reviews: PerformanceReviewRecord[] }>(`/talent/cycles/${id}`),
    updateCycle: (id: string, body: Record<string, unknown>) =>
      request<PerformanceCycleRecord>(`/talent/cycles/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),
    upsertReview: (cycleId: string, body: Record<string, unknown>) =>
      request<PerformanceReviewRecord>(`/talent/cycles/${cycleId}/reviews`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    updateReview: (id: string, body: Record<string, unknown>) =>
      request<PerformanceReviewRecord>(`/talent/reviews/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),
    staffingSnapshot: () => request<StaffingSnapshot>('/staffing/snapshot'),
    listStaffingRequests: (params: { q?: string; status?: string; page?: string; pageSize?: string } = {}) =>
      requestEnvelope<StaffingRequestListItem[]>(`/staffing/requests${query(params)}`),
    createStaffingRequest: (body: Record<string, unknown>) =>
      request<StaffingRequestRecord>('/staffing/requests', { method: 'POST', body: JSON.stringify(body) }),
    getStaffingRequest: (id: string) => request<StaffingRequestRecord>(`/staffing/requests/${id}`),
    updateStaffingRequest: (id: string, body: Record<string, unknown>) =>
      request<StaffingRequestRecord>(`/staffing/requests/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),
    addStaffingRequirement: (id: string, body: Record<string, unknown>) =>
      request<StaffingRequestRecord>(`/staffing/requests/${id}/requirements`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    removeStaffingRequirement: (id: string, requirementId: string) =>
      request<StaffingRequestRecord>(`/staffing/requests/${id}/requirements/${requirementId}`, {
        method: 'DELETE',
      }),
    staffingMatches: (id: string) => request<StaffingMatchRecord[]>(`/staffing/requests/${id}/matches`),
    listAllocations: (params: {
      talentProfileId?: string;
      requestId?: string;
      q?: string;
      status?: string;
      page?: string;
      pageSize?: string;
    } = {}) =>
      requestEnvelope<AllocationRecord[]>(`/staffing/allocations${query(params)}`),
    createAllocation: (body: Record<string, unknown>) =>
      request<AllocationRecord>('/staffing/allocations', { method: 'POST', body: JSON.stringify(body) }),
    updateAllocation: (id: string, body: Record<string, unknown>) =>
      request<AllocationRecord>(`/staffing/allocations/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),
    getAvailability: (id: string) => request<AvailabilityRecord>(`/staffing/people/${id}/availability`),
    updateAvailability: (id: string, body: Record<string, unknown>) =>
      request<AvailabilityRecord>(`/staffing/people/${id}/availability`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),
    staffingBench: () => request<BenchRecord[]>('/staffing/bench'),
    staffingForecast: () => request<StaffingForecastBucket[]>('/staffing/forecast'),
    deliverySnapshot: () => request<DeliverySnapshot>('/delivery/snapshot'),
    listDeliveryProjects: (params: { q?: string; status?: string; page?: string; pageSize?: string } = {}) =>
      requestEnvelope<DeliveryProjectListItem[]>(`/delivery/projects${query(params)}`),
    createDeliveryProject: (body: Record<string, unknown>) =>
      request<DeliveryProjectRecord>('/delivery/projects', { method: 'POST', body: JSON.stringify(body) }),
    getDeliveryProject: (id: string) => request<DeliveryProjectRecord>(`/delivery/projects/${id}`),
    updateDeliveryProject: (id: string, body: Record<string, unknown>) =>
      request<DeliveryProjectRecord>(`/delivery/projects/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
    addDeliveryMember: (id: string, body: Record<string, unknown>) =>
      request<DeliveryProjectRecord>(`/delivery/projects/${id}/members`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    removeDeliveryMember: (id: string, memberId: string) =>
      request<DeliveryProjectRecord>(`/delivery/projects/${id}/members/${memberId}`, { method: 'DELETE' }),
    addDeliveryTask: (
      id: string,
      body: { name: string; billable?: boolean; billRate?: number | null; payRate?: number | null },
    ) =>
      request<DeliveryProjectRecord>(`/delivery/projects/${id}/tasks`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    updateDeliveryTask: (
      id: string,
      taskId: string,
      body: { name?: string; billable?: boolean; billRate?: number; payRate?: number },
    ) =>
      request<DeliveryProjectRecord>(`/delivery/projects/${id}/tasks/${taskId}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),
    removeDeliveryTask: (id: string, taskId: string) =>
      request<DeliveryProjectRecord>(`/delivery/projects/${id}/tasks/${taskId}`, { method: 'DELETE' }),
    addDeliveryMilestone: (id: string, body: Record<string, unknown>) =>
      request<DeliveryProjectRecord>(`/delivery/projects/${id}/milestones`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    updateDeliveryMilestone: (id: string, milestoneId: string, body: Record<string, unknown>) =>
      request<DeliveryProjectRecord>(`/delivery/projects/${id}/milestones/${milestoneId}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),
    captureDeliveryHealth: (id: string, body: Record<string, unknown>) =>
      request<DeliveryProjectRecord>(`/delivery/projects/${id}/health`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    timesheetSnapshot: () => request<TimesheetSnapshot>('/timesheets/snapshot'),
    timesheetHoursReport: (month?: string) =>
      request<TimesheetHoursReport>(`/timesheets/hours-report${query({ month })}`),
    listTimesheets: (
      params: { status?: string; talentProfileId?: string; q?: string; page?: string; pageSize?: string } = {},
    ) => requestEnvelope<TimesheetListItem[]>(`/timesheets${query(params)}`),
    createTimesheet: (body: Record<string, unknown>) =>
      request<TimesheetRecord>('/timesheets', { method: 'POST', body: JSON.stringify(body) }),
    getTimesheet: (id: string) => request<TimesheetRecord>(`/timesheets/${id}`),
    addTimesheetEntry: (id: string, body: Record<string, unknown>) =>
      request<TimesheetRecord>(`/timesheets/${id}/entries`, { method: 'POST', body: JSON.stringify(body) }),
    replaceTimesheetHours: (id: string, body: Record<string, unknown>) =>
      request<TimesheetRecord>(`/timesheets/${id}/hours`, { method: 'PUT', body: JSON.stringify(body) }),
    removeTimesheetEntries: (id: string, entryIds: string[]) =>
      request<TimesheetRecord>(`/timesheets/${id}/entries/bulk-delete`, {
        method: 'POST',
        body: JSON.stringify({ entryIds }),
      }),
    removeTimesheetEntry: (id: string, entryId: string) =>
      request<TimesheetRecord>(`/timesheets/${id}/entries/${entryId}`, { method: 'DELETE' }),
    submitTimesheet: (id: string, body?: { mode?: 'partial' | 'total' }) =>
      request<TimesheetRecord>(`/timesheets/${id}/submit`, {
        method: 'POST',
        body: JSON.stringify(body ?? {}),
      }),
    unsubmitTimesheet: (id: string) => request<TimesheetRecord>(`/timesheets/${id}/unsubmit`, { method: 'POST' }),
    quickWeekTimesheet: (id: string) =>
      request<TimesheetQuickWeekResult>(`/timesheets/${id}/quick-week`, { method: 'POST' }),
    applyTimesheetHolidays: (id: string) =>
      request<{ timesheet: TimesheetRecord; addedCount: number }>(`/timesheets/${id}/apply-holidays`, {
        method: 'POST',
      }),
    approveTimesheet: (id: string, note?: string) =>
      request<TimesheetRecord>(`/timesheets/${id}/approve`, { method: 'POST', body: JSON.stringify({ note }) }),
    rejectTimesheet: (id: string, note?: string) =>
      request<TimesheetRecord>(`/timesheets/${id}/reject`, { method: 'POST', body: JSON.stringify({ note }) }),
    financeSnapshot: () => request<FinanceSnapshot>('/finance/snapshot'),
    listFinanceRates: () => request<FinanceRateRecord[]>('/finance/rates'),
    createFinanceRate: (body: Record<string, unknown>) =>
      request<FinanceRateRecord>('/finance/rates', { method: 'POST', body: JSON.stringify(body) }),
    financeForecast: () => request<FinanceForecastBucket[]>('/finance/forecast'),
    financeActuals: () => request<FinanceSnapshot>('/finance/actuals'),
    automationSnapshot: () => request<AutomationSnapshot>('/automation/snapshot'),
    listAutomationWorkflows: () => request<AutomationWorkflowListItem[]>('/automation/workflows'),
    createAutomationWorkflow: (body: Record<string, unknown>) =>
      request<AutomationWorkflowRecord>('/automation/workflows', { method: 'POST', body: JSON.stringify(body) }),
    getAutomationWorkflow: (id: string) => request<AutomationWorkflowRecord>(`/automation/workflows/${id}`),
    updateAutomationWorkflow: (id: string, body: Record<string, unknown>) =>
      request<AutomationWorkflowRecord>(`/automation/workflows/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),
    runAutomationWorkflow: (id: string) =>
      request<unknown>(`/automation/workflows/${id}/run`, { method: 'POST' }),
    listAutomationExecutions: () => request<AutomationExecutionRecord[]>('/automation/executions'),
    analyticsSnapshot: () => request<AnalyticsSnapshot>('/analytics/snapshot'),
    analyticsDefinitions: () => request<AnalyticsMetricDefinition[]>('/analytics/definitions'),
    analyticsDashboard: (source: string) => request<AnalyticsDashboard>(`/analytics/${source}`),
    listAnalyticsReports: () => request<AnalyticsSavedReportRecord[]>('/analytics/reports'),
    createAnalyticsReport: (body: Record<string, unknown>) =>
      request<AnalyticsSavedReportRecord>('/analytics/reports', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    getAnalyticsReport: (id: string) => request<AnalyticsSavedReportRecord>(`/analytics/reports/${id}`),
    listAnalyticsExports: () => request<AnalyticsExportRecord[]>('/analytics/exports'),
    createAnalyticsExport: (body: Record<string, unknown>) =>
      request<AnalyticsExportRecord>('/analytics/exports', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    getAnalyticsExport: (id: string) => request<AnalyticsExportRecord>(`/analytics/exports/${id}`),
    downloadAnalyticsExport: (id: string) =>
      request<AnalyticsExportDownload>(`/analytics/exports/${id}/download`),
    search: (q: string, limit = 8) =>
      request<GlobalSearchResult>(`/search?q=${encodeURIComponent(q)}&limit=${limit}`),
    aiStatus: () => request<AiGatewayStatus>('/ai/status'),
    getTimesheetMonthSummary: (talentProfileId: string, month: string) =>
      request<TimesheetMonthSummary>(
        `/timesheets/month-summary?talentProfileId=${encodeURIComponent(talentProfileId)}&month=${encodeURIComponent(month)}`,
      ),
    getTimesheetMonthGrid: (talentProfileId: string, month: string) =>
      request<TimesheetMonthGrid>(
        `/timesheets/month-grid?talentProfileId=${encodeURIComponent(talentProfileId)}&month=${encodeURIComponent(month)}`,
      ),
    getTimesheetMonthView: (talentProfileId: string, month: string) =>
      request<TimesheetMonthView>(
        `/timesheets/month-view?talentProfileId=${encodeURIComponent(talentProfileId)}&month=${encodeURIComponent(month)}`,
      ),
    getTimesheetOptions: (talentProfileId?: string, periodStart?: string) => {
      const qs = new URLSearchParams();
      if (talentProfileId) qs.set('talentProfileId', talentProfileId);
      if (periodStart) qs.set('periodStart', periodStart);
      const s = qs.toString();
      return request<TimesheetOptions>(s ? `/timesheets/options?${s}` : '/timesheets/options');
    },
    listHolidays: (year?: number, country?: string) => {
      const qs = new URLSearchParams();
      if (year) qs.set('year', String(year));
      if (country) qs.set('country', country);
      const s = qs.toString();
      return request<OrganizationHolidayRecord[]>(s ? `/timesheets/holidays?${s}` : '/timesheets/holidays');
    },
    preloadHolidays: (body: { holidays?: Array<{ date: string; name: string; country?: string }>; preset?: string; year?: number }) =>
      request<OrganizationHolidayRecord[]>('/timesheets/holidays', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    deleteHoliday: (holidayId: string) =>
      request<{ ok: boolean }>(`/timesheets/holidays/${holidayId}`, { method: 'DELETE' }),
    listHolidayCalendars: () => request<HolidayCalendarRecord[]>('/timesheets/holiday-calendars'),
    saveHolidayCalendar: (body: {
      id?: string;
      name: string;
      countries: string[];
      memberCountries: string[];
    }) =>
      request<HolidayCalendarRecord[]>('/timesheets/holiday-calendars', {
        method: 'PUT',
        body: JSON.stringify(body),
      }),
    deleteHolidayCalendar: (calendarId: string) =>
      request<HolidayCalendarRecord[]>(`/timesheets/holiday-calendars/${calendarId}`, { method: 'DELETE' }),
    saveTimesheetPreferences: (body: { copyLastWeek?: boolean; holidayCalendarId?: string | null }) =>
      request<TimesheetOptions>('/timesheets/preferences', {
        method: 'PUT',
        body: JSON.stringify(body),
      }),
    importHumandVacations: (body: {
      entries: Array<{ email: string; startDate: string; endDate: string; type?: string }>;
    }) =>
      request<HumandImportResult>('/timesheets/import-humand', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    getTimesheetBasicItems: () => request<string[]>('/timesheets/basic-items'),
    saveTimesheetBasicItems: (items: string[]) =>
      request<string[]>('/timesheets/basic-items', { method: 'PUT', body: JSON.stringify({ items }) }),
    openMyTimesheetWeek: (periodStart?: string, talentProfileId?: string) =>
      request<TimesheetRecord>('/timesheets/my-week', {
        method: 'POST',
        body: JSON.stringify({
          ...(periodStart ? { periodStart } : {}),
          ...(talentProfileId ? { talentProfileId } : {}),
        }),
      }),
    updateMember: (
      id: string,
      body: { status?: 'ACTIVE' | 'DISABLED'; roleKey?: string; roleKeys?: string[] },
    ) =>
      request<MemberRecord>(`/organization/members/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),
    removeMember: (id: string) =>
      request<{ removed: boolean }>(`/organization/members/${id}`, { method: 'DELETE' }),
    deleteResume: (candidateId: string, resumeId: string) =>
      request<CandidateRecord>(`/recruiting/candidates/${candidateId}/resumes/${resumeId}`, {
        method: 'DELETE',
      }),
    getPublicCareers: (slug: string) =>
      request<PublicCareersResponse>(`/public/careers/${encodeURIComponent(slug)}`),
    getPublicJob: (slug: string, jobId: string) =>
      request<{ organization: { name: string; slug: string }; job: PublicCareersJob }>(
        `/public/careers/${encodeURIComponent(slug)}/jobs/${encodeURIComponent(jobId)}`,
      ),
    applyPublicJob: (
      slug: string,
      jobId: string,
      body: {
        firstName: string;
        lastName: string;
        email: string;
        phone?: string;
        linkedinUrl?: string;
        notes?: string;
      },
    ) =>
      request<{ applied: boolean; submissionId: string }>(
        `/public/careers/${encodeURIComponent(slug)}/jobs/${encodeURIComponent(jobId)}/apply`,
        { method: 'POST', body: JSON.stringify(body) },
      ),
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
