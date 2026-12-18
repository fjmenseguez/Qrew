import { Body, Controller, Delete, Get, Inject, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { FEATURE_KEYS, MODULE_KEYS, PERMISSIONS } from '@qrew/types';
import { forbidden } from '../../common/app.exception.js';
import { AuthGuard } from '../../common/auth.guard.js';
import { CurrentContext } from '../../common/current-context.js';
import { FeatureGuard, RequireFeature } from '../../common/feature.guard.js';
import { ModuleGuard, RequireModule } from '../../common/module.guard.js';
import { PermissionGuard, RequirePermission } from '../../common/permission.guard.js';
import type { RequestContext } from '../../common/request-context.js';
import { ApiSessionAuth } from '../../common/swagger.js';
import { TimesheetReportService } from './timesheet-report.service.js';
import { TimesheetService } from './timesheet.service.js';

function assertAnyPermission(context: RequestContext, allowed: string[]) {
  if (!allowed.some((perm) => context.permissions.includes(perm))) {
    throw forbidden('You do not have permission to access timesheets.');
  }
}

@ApiTags('timesheets')
@ApiSessionAuth()
@Controller('timesheets')
@UseGuards(AuthGuard, ModuleGuard, PermissionGuard, FeatureGuard)
@RequireModule(MODULE_KEYS.TIMESHEETS)
export class TimesheetController {
  constructor(
    @Inject(TimesheetService) private readonly timesheets: TimesheetService,
    @Inject(TimesheetReportService) private readonly reports: TimesheetReportService,
  ) {}

  @Get('snapshot')
  @RequirePermission(PERMISSIONS.TIMESHEETS_READ)
  @ApiOperation({ summary: 'Timesheet workflow counts' })
  async snapshot(@CurrentContext() context: RequestContext) {
    return { data: await this.timesheets.snapshot(context.organizationId) };
  }

  @Get('options')
  @ApiOperation({ summary: 'Assigned projects (by active allocations) and basic items available for timesheet entry' })
  async options(
    @CurrentContext() context: RequestContext,
    @Query('talentProfileId') talentProfileId?: string,
    @Query('periodStart') periodStart?: string,
  ) {
    assertAnyPermission(context, [PERMISSIONS.TIMESHEETS_READ, PERMISSIONS.TIMESHEETS_EMPLOYEE_LOADER]);
    return { data: await this.timesheets.options(context, talentProfileId, periodStart) };
  }

  @Get('holidays')
  @ApiOperation({ summary: 'List organization holidays' })
  async listHolidays(
    @CurrentContext() context: RequestContext,
    @Query('year') year?: string,
    @Query('country') country?: string,
  ) {
    assertAnyPermission(context, [
      PERMISSIONS.TIMESHEETS_READ,
      PERMISSIONS.TIMESHEETS_EMPLOYEE_LOADER,
      PERMISSIONS.SETTINGS_READ,
    ]);
    return {
      data: await this.timesheets.listHolidays(
        context.organizationId,
        year ? Number(year) : undefined,
        country,
      ),
    };
  }

  @Post('holidays')
  @RequirePermission(PERMISSIONS.SETTINGS_UPDATE)
  @ApiOperation({ summary: 'Preload or create organization holidays' })
  async preloadHolidays(
    @CurrentContext() context: RequestContext,
    @Body()
    body: {
      holidays?: Array<{ date: string; name: string; country?: string }>;
      preset?: string;
      year?: number;
    },
  ) {
    return {
      data: await this.timesheets.preloadHolidays(context.organizationId, context.userId, body),
    };
  }

  @Delete('holidays/:holidayId')
  @RequirePermission(PERMISSIONS.SETTINGS_UPDATE)
  @ApiOperation({ summary: 'Delete an organization holiday' })
  async deleteHoliday(@CurrentContext() context: RequestContext, @Param('holidayId') holidayId: string) {
    return { data: await this.timesheets.deleteHoliday(context.organizationId, holidayId) };
  }

  @Get('holiday-calendars')
  @ApiOperation({ summary: 'Holiday country groups used to assign calendars to people' })
  async listHolidayCalendars(@CurrentContext() context: RequestContext) {
    assertAnyPermission(context, [
      PERMISSIONS.TIMESHEETS_READ,
      PERMISSIONS.TIMESHEETS_EMPLOYEE_LOADER,
      PERMISSIONS.SETTINGS_READ,
      PERMISSIONS.TALENT_READ,
    ]);
    return { data: await this.timesheets.listHolidayCalendars(context.organizationId, context.userId) };
  }

  @Put('holiday-calendars')
  @RequirePermission(PERMISSIONS.SETTINGS_UPDATE)
  @ApiOperation({ summary: 'Create or update a holiday country group (e.g. Peru uses US holidays)' })
  async saveHolidayCalendar(
    @CurrentContext() context: RequestContext,
    @Body() body: { id?: string; name?: string; countries?: string[]; memberCountries?: string[] },
  ) {
    return { data: await this.timesheets.saveHolidayCalendar(context.organizationId, context.userId, body) };
  }

  @Delete('holiday-calendars/:calendarId')
  @RequirePermission(PERMISSIONS.SETTINGS_UPDATE)
  async deleteHolidayCalendar(@CurrentContext() context: RequestContext, @Param('calendarId') calendarId: string) {
    return { data: await this.timesheets.deleteHolidayCalendar(context.organizationId, calendarId) };
  }

  @Put('preferences')
  @ApiOperation({ summary: 'Save the current user timesheet preferences (copy last week, holiday calendar)' })
  async savePreferences(
    @CurrentContext() context: RequestContext,
    @Body() body: { copyLastWeek?: boolean; holidayCalendarId?: string | null },
  ) {
    assertAnyPermission(context, [PERMISSIONS.TIMESHEETS_WRITE, PERMISSIONS.TIMESHEETS_EMPLOYEE_LOADER]);
    return { data: await this.timesheets.saveTimesheetPreferences(context, body) };
  }

  @Post('import-humand')
  @RequirePermission(PERMISSIONS.TIMESHEETS_APPROVE)
  @ApiOperation({ summary: 'Import employee vacations / time off from Humand export' })
  async importHumand(
    @CurrentContext() context: RequestContext,
    @Body()
    body: {
      entries?: Array<{ email: string; startDate: string; endDate: string; type?: string }>;
    },
  ) {
    return {
      data: await this.timesheets.importHumandVacations(
        context.organizationId,
        context.userId,
        body.entries ?? [],
      ),
    };
  }

  @Get('basic-items')
  @ApiOperation({ summary: 'Basic configurable timesheet items for the organization' })
  async getBasicItems(@CurrentContext() context: RequestContext) {
    assertAnyPermission(context, [
      PERMISSIONS.TIMESHEETS_READ,
      PERMISSIONS.TIMESHEETS_EMPLOYEE_LOADER,
      PERMISSIONS.SETTINGS_READ,
    ]);
    return { data: await this.timesheets.getBasicItems(context.organizationId) };
  }

  @Put('basic-items')
  @RequirePermission(PERMISSIONS.SETTINGS_UPDATE)
  @ApiOperation({ summary: 'Update basic configurable timesheet items for the organization' })
  async saveBasicItems(@CurrentContext() context: RequestContext, @Body() body: { items?: unknown }) {
    return { data: await this.timesheets.saveBasicItems(context.organizationId, context.userId, body.items) };
  }

  @Post('my-week')
  @ApiOperation({ summary: 'Open or create the current user timesheet for a week' })
  async openMyWeek(
    @CurrentContext() context: RequestContext,
    @Body() body: { periodStart?: unknown; talentProfileId?: unknown },
  ) {
    assertAnyPermission(context, [PERMISSIONS.TIMESHEETS_WRITE, PERMISSIONS.TIMESHEETS_EMPLOYEE_LOADER]);
    return { data: await this.timesheets.openMyWeek(context, body.periodStart, body.talentProfileId) };
  }

  @Get('month-summary')
  @ApiOperation({ summary: 'Monthly logged and remaining time for a person' })
  async monthSummary(
    @CurrentContext() context: RequestContext,
    @Query('talentProfileId') talentProfileId = '',
    @Query('month') month = '',
  ) {
    assertAnyPermission(context, [PERMISSIONS.TIMESHEETS_READ, PERMISSIONS.TIMESHEETS_EMPLOYEE_LOADER]);
    return { data: await this.timesheets.monthSummary(context, talentProfileId, month) };
  }

  @Get('month-grid')
  @ApiOperation({ summary: 'Monthly calendar grid with daily hours, holidays, and PTO' })
  async monthGrid(
    @CurrentContext() context: RequestContext,
    @Query('talentProfileId') talentProfileId = '',
    @Query('month') month = '',
  ) {
    assertAnyPermission(context, [PERMISSIONS.TIMESHEETS_READ, PERMISSIONS.TIMESHEETS_EMPLOYEE_LOADER]);
    return { data: await this.timesheets.monthGrid(context, talentProfileId, month) };
  }

  @Get('month-view')
  @ApiOperation({ summary: 'Monthly capacity summary and calendar grid in one round trip' })
  async monthView(
    @CurrentContext() context: RequestContext,
    @Query('talentProfileId') talentProfileId = '',
    @Query('month') month = '',
  ) {
    assertAnyPermission(context, [PERMISSIONS.TIMESHEETS_READ, PERMISSIONS.TIMESHEETS_EMPLOYEE_LOADER]);
    return { data: await this.timesheets.monthView(context, talentProfileId, month) };
  }

  @Get('hours-report')
  @RequirePermission(PERMISSIONS.TIMESHEETS_READ)
  @ApiOperation({
    summary: 'Hours by account and item, missing loaders, and billable amount for the month',
  })
  async hoursReport(@CurrentContext() context: RequestContext, @Query('month') month?: string) {
    return { data: await this.reports.hoursReport(context, month) };
  }

  @Get()
  @ApiOperation({ summary: 'List timesheets' })
  list(
    @CurrentContext() context: RequestContext,
    @Query('status') status?: string,
    @Query('talentProfileId') talentProfileId?: string,
    @Query('q') q?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    assertAnyPermission(context, [PERMISSIONS.TIMESHEETS_READ, PERMISSIONS.TIMESHEETS_EMPLOYEE_LOADER]);
    return this.timesheets.list(context, { status, talentProfileId, q, page, pageSize });
  }

  @Post()
  @ApiOperation({ summary: 'Create a weekly timesheet' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['talentProfileId', 'periodStart'],
      properties: {
        talentProfileId: { type: 'string', format: 'uuid' },
        periodStart: { type: 'string', format: 'date' },
      },
    },
  })
  async create(@CurrentContext() context: RequestContext, @Body() body: Record<string, unknown>) {
    assertAnyPermission(context, [PERMISSIONS.TIMESHEETS_WRITE, PERMISSIONS.TIMESHEETS_EMPLOYEE_LOADER]);
    return { data: await this.timesheets.create(context, body) };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a timesheet' })
  async get(@CurrentContext() context: RequestContext, @Param('id') id: string) {
    assertAnyPermission(context, [PERMISSIONS.TIMESHEETS_READ, PERMISSIONS.TIMESHEETS_EMPLOYEE_LOADER]);
    return { data: await this.timesheets.get(context, id) };
  }

  @Put(':id/hours')
  @ApiOperation({ summary: 'Replace hours for a cell in one round trip' })
  async replaceHours(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    assertAnyPermission(context, [PERMISSIONS.TIMESHEETS_WRITE, PERMISSIONS.TIMESHEETS_EMPLOYEE_LOADER]);
    return { data: await this.timesheets.replaceHours(context, id, body) };
  }

  @Post(':id/entries/bulk-delete')
  @ApiOperation({ summary: 'Remove multiple timesheet entries in one round trip' })
  async removeEntries(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: { entryIds?: string[] },
  ) {
    assertAnyPermission(context, [PERMISSIONS.TIMESHEETS_WRITE, PERMISSIONS.TIMESHEETS_EMPLOYEE_LOADER]);
    return { data: await this.timesheets.removeEntries(context, id, body.entryIds ?? []) };
  }

  @Post(':id/entries')
  @ApiOperation({ summary: 'Add a timesheet entry' })
  async addEntry(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    assertAnyPermission(context, [PERMISSIONS.TIMESHEETS_WRITE, PERMISSIONS.TIMESHEETS_EMPLOYEE_LOADER]);
    return { data: await this.timesheets.addEntry(context, id, body) };
  }

  @Delete(':id/entries/:entryId')
  @ApiOperation({ summary: 'Remove a timesheet entry' })
  async removeEntry(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Param('entryId') entryId: string,
  ) {
    assertAnyPermission(context, [PERMISSIONS.TIMESHEETS_WRITE, PERMISSIONS.TIMESHEETS_EMPLOYEE_LOADER]);
    return { data: await this.timesheets.removeEntry(context, id, entryId) };
  }

  @Post(':id/submit')
  @ApiOperation({ summary: 'Submit a timesheet for approval (partial = entries through today)' })
  async submit(
    @CurrentContext() context: RequestContext,
    @Param('id') id: string,
    @Body() body?: { mode?: 'partial' | 'total' },
  ) {
    assertAnyPermission(context, [PERMISSIONS.TIMESHEETS_WRITE, PERMISSIONS.TIMESHEETS_EMPLOYEE_LOADER]);
    const mode = body?.mode === 'partial' ? 'partial' : 'total';
    return { data: await this.timesheets.submit(context, id, mode) };
  }

  @Post(':id/unsubmit')
  @ApiOperation({ summary: 'Unsubmit a submitted (not yet approved) timesheet back to draft' })
  async unsubmit(@CurrentContext() context: RequestContext, @Param('id') id: string) {
    assertAnyPermission(context, [PERMISSIONS.TIMESHEETS_WRITE, PERMISSIONS.TIMESHEETS_EMPLOYEE_LOADER]);
    return { data: await this.timesheets.unsubmit(context, id) };
  }

  @Post(':id/quick-week')
  @ApiOperation({ summary: 'Copy entries from the previous week, validating current allocations and options' })
  async quickWeek(@CurrentContext() context: RequestContext, @Param('id') id: string) {
    assertAnyPermission(context, [PERMISSIONS.TIMESHEETS_WRITE, PERMISSIONS.TIMESHEETS_EMPLOYEE_LOADER]);
    return { data: await this.timesheets.quickWeek(context, id) };
  }

  @Post(':id/apply-holidays')
  @ApiOperation({ summary: 'Auto-fill organization holidays falling in this timesheet week' })
  async applyHolidays(@CurrentContext() context: RequestContext, @Param('id') id: string) {
    assertAnyPermission(context, [PERMISSIONS.TIMESHEETS_WRITE, PERMISSIONS.TIMESHEETS_EMPLOYEE_LOADER]);
    return { data: await this.timesheets.applyHolidays(context, id) };
  }

  @Post(':id/approve')
  @RequirePermission(PERMISSIONS.TIMESHEETS_APPROVE)
  @RequireFeature(FEATURE_KEYS.TIMESHEETS_APPROVAL)
  @ApiOperation({ summary: 'Approve a submitted timesheet' })
  async approve(@CurrentContext() context: RequestContext, @Param('id') id: string, @Body() body: Record<string, unknown>) {
    return { data: await this.timesheets.decide(context.organizationId, context.userId, id, 'APPROVED', body.note, context.features) };
  }

  @Post(':id/reject')
  @RequirePermission(PERMISSIONS.TIMESHEETS_APPROVE)
  @RequireFeature(FEATURE_KEYS.TIMESHEETS_APPROVAL)
  @ApiOperation({ summary: 'Reject a submitted timesheet' })
  async reject(@CurrentContext() context: RequestContext, @Param('id') id: string, @Body() body: Record<string, unknown>) {
    return { data: await this.timesheets.decide(context.organizationId, context.userId, id, 'REJECTED', body.note, context.features) };
  }
}
