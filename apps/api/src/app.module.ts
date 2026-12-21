import { Module } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { loadEnv } from '@qrew/config';
import { AuthGuard } from './common/auth.guard.js';
import { HttpCacheInterceptor } from './common/http-cache.interceptor.js';
import { HttpExceptionFilter } from './common/http-exception.filter.js';
import { FeatureGuard } from './common/feature.guard.js';
import { ModuleGuard } from './common/module.guard.js';
import { PermissionGuard } from './common/permission.guard.js';
import { RateLimitGuard } from './common/rate-limit.guard.js';
import { PrismaService } from './infrastructure/prisma.service.js';
import { EmailQueueService } from './infrastructure/email-queue.service.js';
import { RedisService } from './infrastructure/redis.service.js';
import { AuditService } from './modules/audit/audit.service.js';
import { EntitlementService } from './modules/entitlements/entitlement.service.js';
import { HealthController } from './modules/health/health.controller.js';
import { HealthService } from './modules/health/health.service.js';
import { AuthController } from './modules/identity/auth.controller.js';
import { AuthService } from './modules/identity/auth.service.js';
import { OauthService } from './modules/identity/oauth.service.js';
import { CrmController } from './modules/crm/crm.controller.js';
import { CrmService } from './modules/crm/crm.service.js';
import { DomainEventService } from './modules/events/domain-event.service.js';
import { HiringService } from './modules/recruiting/hiring.service.js';
import { ResumeFileService } from './modules/recruiting/resume-file.service.js';
import { RecruitingController } from './modules/recruiting/recruiting.controller.js';
import { PublicCareersController } from './modules/recruiting/public-careers.controller.js';
import { RecruitingService } from './modules/recruiting/recruiting.service.js';
import { TalentController } from './modules/talent/talent.controller.js';
import { TalentService } from './modules/talent/talent.service.js';
import { StaffingController } from './modules/staffing/staffing.controller.js';
import { StaffingService } from './modules/staffing/staffing.service.js';
import { DeliveryController } from './modules/delivery/delivery.controller.js';
import { DeliveryService } from './modules/delivery/delivery.service.js';
import { TimesheetController } from './modules/timesheets/timesheet.controller.js';
import { TimesheetReportService } from './modules/timesheets/timesheet-report.service.js';
import { TimesheetService } from './modules/timesheets/timesheet.service.js';
import { FinanceController } from './modules/finance/finance.controller.js';
import { FinanceService } from './modules/finance/finance.service.js';
import { AutomationController } from './modules/automation/automation.controller.js';
import { AutomationService } from './modules/automation/automation.service.js';
import { AnalyticsController } from './modules/analytics/analytics.controller.js';
import { AnalyticsService } from './modules/analytics/analytics.service.js';
import { ApiKeyService } from './modules/identity/api-key.service.js';
import { MembershipService } from './modules/tenancy/membership.service.js';
import { OrganizationController } from './modules/tenancy/organization.controller.js';
import { OrganizationService } from './modules/tenancy/organization.service.js';
import { TenantContextService } from './modules/tenancy/tenant-context.service.js';
import { SecretBox } from './modules/storage/secret-box.js';
import { StorageService } from './modules/storage/storage.service.js';
import { StorageController } from './modules/storage/storage.controller.js';
import { IntegrationsService } from './modules/integrations/integrations.service.js';
import { IntegrationsController } from './modules/integrations/integrations.controller.js';
import { CronController } from './modules/integrations/cron.controller.js';
import { SearchController } from './modules/search/search.controller.js';
import { SearchService } from './modules/search/search.service.js';
import { AiController } from './modules/ai/ai.controller.js';
import { AiGatewayService } from './modules/ai/ai-gateway.service.js';
import { ErrorLogController } from './modules/error-log/error-log.controller.js';
import { ErrorLogService } from './modules/error-log/error-log.service.js';

@Module({
  controllers: [
    HealthController,
    AuthController,
    OrganizationController,
    RecruitingController,
    PublicCareersController,
    CrmController,
    TalentController,
    StaffingController,
    DeliveryController,
    TimesheetController,
    FinanceController,
    AutomationController,
    AnalyticsController,
    StorageController,
    IntegrationsController,
    CronController,
    SearchController,
    AiController,
    ErrorLogController,
  ],
  providers: [
    PrismaService,
    EmailQueueService,
    RedisService,
    HealthService,
    AuditService,
    EntitlementService,
    TenantContextService,
    AuthService,
    OauthService,
    MembershipService,
    OrganizationService,
    DomainEventService,
    RecruitingService,
    HiringService,
    CrmService,
    TalentService,
    StaffingService,
    DeliveryService,
    TimesheetService,
    TimesheetReportService,
    FinanceService,
    AutomationService,
    AnalyticsService,
    ApiKeyService,
    ResumeFileService,
    StorageService,
    IntegrationsService,
    SearchService,
    AiGatewayService,
    ErrorLogService,
    { provide: SecretBox, useFactory: () => new SecretBox(() => loadEnv().STORAGE_ENCRYPTION_KEY) },
    AuthGuard,
    PermissionGuard,
    ModuleGuard,
    FeatureGuard,
    RateLimitGuard,
    { provide: APP_INTERCEPTOR, useClass: HttpCacheInterceptor },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
  ],
})
export class AppModule {}
