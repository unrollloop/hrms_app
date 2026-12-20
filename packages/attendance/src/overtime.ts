import {
  ApproverRoleType,
  OvertimeDayType,
  OvertimePolicy,
  OvertimeRateOverride,
  OvertimeRequest,
  OvertimeRoundingMode,
  SupplementaryPayrollAdjustment,
  WorkflowApprovalStep,
  WorkflowAuditEntry,
} from '@minihrms/types';
import { InMemoryMiniHrmsDb } from '@minihrms/database';
import { AttendanceDomainError } from './errors';
import {
  AttendanceActorContext,
  getDayAttendanceAndRosterSnapshot,
  getEmployeeAttendanceMeta,
  isSelfRequest,
} from './regularisation';

function roundMinutesByPolicy(
  minutes: number,
  intervalMinutes: number,
  mode: OvertimeRoundingMode
): number {
  const interval = Math.max(1, intervalMinutes || 15);
  if (minutes <= 0) return 0;
  if (mode === 'down') {
    return Math.floor(minutes / interval) * interval;
  }
  if (mode === 'up') {
    return Math.ceil(minutes / interval) * interval;
  }
  return Math.round(minutes / interval) * interval;
}

function buildSteps(policy: OvertimePolicy): WorkflowApprovalStep[] {
  const stages: ApproverRoleType[] =
    policy.approvalMode === 'single'
      ? [policy.approvalStages[0] || 'reporting_manager']
      : policy.approvalStages.length > 0
        ? policy.approvalStages
        : ['reporting_manager', 'hr', 'director'];
  return stages.map((role, idx) => ({
    stageOrder: idx,
    approverRole: role,
    status: 'pending',
  }));
}

function appendHistory(req: OvertimeRequest, entry: Omit<WorkflowAuditEntry, 'id' | 'timestamp'>) {
  req.history.push({
    id: `hist-ot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    ...entry,
  });
}

function findCategoryOverride(
  db: InMemoryMiniHrmsDb,
  overrides: OvertimeRateOverride[],
  staffCategoryId?: string,
  staffCategory?: string
): OvertimeRateOverride | undefined {
  if (!overrides || overrides.length === 0) return undefined;
  const catRecord = staffCategoryId
    ? db.staffCategories.find(c => c.id === staffCategoryId || c.templateId === staffCategoryId)
    : undefined;
  const candidates = new Set(
    [
      staffCategoryId,
      catRecord?.id,
      catRecord?.templateId,
      catRecord?.code,
      catRecord?.name,
      staffCategory,
    ]
      .filter(Boolean)
      .map(s => String(s).trim().toLowerCase())
  );
  return overrides.find(
    o => candidates.has(String(o.key).trim().toLowerCase()) || (o.label && candidates.has(o.label.trim().toLowerCase()))
  );
}

export function getOvertimePolicies(db: InMemoryMiniHrmsDb, organisationId: string): OvertimePolicy[] {
  return db.overtimePolicies
    .filter(p => p.organisationId === organisationId)
    .sort((a, b) => String(b.effectiveFrom).localeCompare(String(a.effectiveFrom)))
    .map(p => ({
      ...p,
      isActive: Boolean(p.isActive),
      requireEvidence: Boolean(p.requireEvidence),
      departmentOverrides: [...(p.departmentOverrides || [])],
      categoryOverrides: [...(p.categoryOverrides || [])],
      approvalStages: [...(p.approvalStages || ['reporting_manager'])],
    }));
}

export function createOrUpdateOvertimePolicy(
  db: InMemoryMiniHrmsDb,
  organisationId: string,
  input: {
    id?: string;
    name: string;
    effectiveFrom: string;
    effectiveTo?: string;
    isActive?: boolean;
    minDurationMinutes: number;
    roundingIntervalMinutes: number;
    roundingMode: OvertimeRoundingMode;
    weekdayRatePaise: number;
    weeklyOffRatePaise: number;
    holidayRatePaise: number;
    departmentOverrides?: OvertimeRateOverride[];
    categoryOverrides?: OvertimeRateOverride[];
    approvalMode: 'single' | 'multi';
    approvalStages: ApproverRoleType[];
    requireEvidence?: boolean;
    monthlyMaxHours: number;
  },
  actor: AttendanceActorContext
): OvertimePolicy {
  if (!String(input.name || '').trim()) {
    throw new AttendanceDomainError(400, 'INVALID_POLICY_NAME', 'Policy name is required');
  }
  if (!input.effectiveFrom || !/^\d{4}-\d{2}-\d{2}$/.test(input.effectiveFrom)) {
    throw new AttendanceDomainError(400, 'INVALID_EFFECTIVE_DATE', 'effectiveFrom must be YYYY-MM-DD');
  }
  if (Number(input.weekdayRatePaise) <= 0 || Number(input.weeklyOffRatePaise) <= 0 || Number(input.holidayRatePaise) <= 0) {
    throw new AttendanceDomainError(400, 'INVALID_RATES', 'Weekday, weekly-off, and holiday rates must be greater than zero');
  }
  if (Number(input.minDurationMinutes) < 0 || Number(input.roundingIntervalMinutes) < 1 || Number(input.monthlyMaxHours) <= 0) {
    throw new AttendanceDomainError(400, 'INVALID_THRESHOLDS', 'Minimum duration, rounding interval, and monthly cap must be valid positive numbers');
  }
  const rawStages = Array.isArray(input.approvalStages) && input.approvalStages.length > 0 ? input.approvalStages : ['reporting_manager'];
  const stages: ApproverRoleType[] = input.approvalMode === 'single' ? [rawStages[0]] : rawStages;
  const now = new Date().toISOString();

  const existing = input.id
    ? db.overtimePolicies.find(p => p.id === input.id && p.organisationId === organisationId)
    : undefined;

  if (existing) {
    Object.assign(existing, {
      name: input.name.trim(),
      effectiveFrom: input.effectiveFrom,
      effectiveTo: input.effectiveTo || undefined,
      isActive: input.isActive !== undefined ? Boolean(input.isActive) : true,
      minDurationMinutes: Number(input.minDurationMinutes),
      roundingIntervalMinutes: Number(input.roundingIntervalMinutes),
      roundingMode: input.roundingMode || 'nearest',
      weekdayRatePaise: Math.round(Number(input.weekdayRatePaise)),
      weeklyOffRatePaise: Math.round(Number(input.weeklyOffRatePaise)),
      holidayRatePaise: Math.round(Number(input.holidayRatePaise)),
      departmentOverrides: Array.isArray(input.departmentOverrides) ? input.departmentOverrides : existing.departmentOverrides,
      categoryOverrides: Array.isArray(input.categoryOverrides) ? input.categoryOverrides : existing.categoryOverrides,
      approvalMode: input.approvalMode === 'multi' ? 'multi' : 'single',
      approvalStages: stages,
      requireEvidence: Boolean(input.requireEvidence),
      monthlyMaxHours: Number(input.monthlyMaxHours),
      updatedBy: actor.membershipId,
      updatedAt: now,
    });
    db.logAudit({
      organisationId,
      entityType: 'overtime_policy',
      entityId: existing.id,
      action: 'UPDATE',
      performedBy: actor.personId,
      newValues: existing,
      reason: `Updated overtime policy "${existing.name}"`,
    });
    return existing;
  }

  const created: OvertimePolicy = {
    id: `ot-pol-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    organisationId,
    name: input.name.trim(),
    effectiveFrom: input.effectiveFrom,
    effectiveTo: input.effectiveTo || undefined,
    isActive: input.isActive !== undefined ? Boolean(input.isActive) : true,
    minDurationMinutes: Number(input.minDurationMinutes),
    roundingIntervalMinutes: Number(input.roundingIntervalMinutes),
    roundingMode: input.roundingMode || 'nearest',
    weekdayRatePaise: Math.round(Number(input.weekdayRatePaise)),
    weeklyOffRatePaise: Math.round(Number(input.weeklyOffRatePaise)),
    holidayRatePaise: Math.round(Number(input.holidayRatePaise)),
    departmentOverrides: Array.isArray(input.departmentOverrides) ? input.departmentOverrides : [],
    categoryOverrides: Array.isArray(input.categoryOverrides) ? input.categoryOverrides : [],
    approvalMode: input.approvalMode === 'multi' ? 'multi' : 'single',
    approvalStages: stages,
    requireEvidence: Boolean(input.requireEvidence),
    monthlyMaxHours: Number(input.monthlyMaxHours),
    createdBy: actor.membershipId,
    updatedBy: actor.membershipId,
    createdAt: now,
    updatedAt: now,
  };

  db.overtimePolicies.unshift(created);
  db.logAudit({
    organisationId,
    entityType: 'overtime_policy',
    entityId: created.id,
    action: 'CREATE',
    performedBy: actor.personId,
    newValues: created,
    reason: `Created effective-dated overtime policy "${created.name}" (${created.effectiveFrom})`,
  });
  return created;
}

export function resolveEffectiveOvertimeRule(
  db: InMemoryMiniHrmsDb,
  organisationId: string,
  date: string,
  departmentId?: string,
  staffCategoryId?: string,
  staffCategory?: string
): {
  policy: OvertimePolicy;
  weekdayRatePaise: number;
  weeklyOffRatePaise: number;
  holidayRatePaise: number;
  minDurationMinutes: number;
  monthlyMaxHours: number;
  rateSource: 'category_override' | 'department_override' | 'organisation_default';
} {
  const candidates = db.overtimePolicies
    .filter(
      p =>
        p.organisationId === organisationId &&
        Boolean(p.isActive) &&
        p.effectiveFrom <= date &&
        (!p.effectiveTo || p.effectiveTo >= date)
    )
    .sort((a, b) => String(b.effectiveFrom).localeCompare(String(a.effectiveFrom)));

  const policy = candidates[0];
  if (!policy) {
    throw new AttendanceDomainError(
      400,
      'OVERTIME_POLICY_NOT_CONFIGURED',
      `No active effective-dated overtime policy is configured for organisation on ${date}`
    );
  }

  const catOverride = findCategoryOverride(db, policy.categoryOverrides || [], staffCategoryId, staffCategory);
  const deptOverride = departmentId
    ? (policy.departmentOverrides || []).find(d => d.key === departmentId)
    : undefined;

  // Priority: Employee category override > Department override > Organisation base rate (or blend if only one exists)
  const chosen = catOverride || deptOverride;
  const rateSource = catOverride
    ? 'category_override'
    : deptOverride
      ? 'department_override'
      : 'organisation_default';

  return {
    policy,
    weekdayRatePaise: chosen ? chosen.weekdayRatePaise : policy.weekdayRatePaise,
    weeklyOffRatePaise: chosen ? chosen.weeklyOffRatePaise : policy.weeklyOffRatePaise,
    holidayRatePaise: chosen ? chosen.holidayRatePaise : policy.holidayRatePaise,
    minDurationMinutes: chosen?.minDurationMinutes ?? policy.minDurationMinutes,
    monthlyMaxHours: chosen?.monthlyMaxHours ?? policy.monthlyMaxHours,
    rateSource,
  };
}

export function rateForDayType(
  rule: ReturnType<typeof resolveEffectiveOvertimeRule>,
  dayType: OvertimeDayType
): number {
  if (dayType === 'holiday') return rule.holidayRatePaise;
  if (dayType === 'weekly_off') return rule.weeklyOffRatePaise;
  return rule.weekdayRatePaise;
}

export function getMonthlyOvertimeHoursUsed(
  db: InMemoryMiniHrmsDb,
  organisationId: string,
  membershipId: string,
  payrollMonth: string,
  excludeRequestId?: string
): number {
  return db.overtimeRequests
    .filter(
      o =>
        o.organisationId === organisationId &&
        o.membershipId === membershipId &&
        o.payrollMonth === payrollMonth &&
        o.id !== excludeRequestId &&
        o.status !== 'rejected' &&
        o.status !== 'cancelled'
    )
    .reduce((sum, o) => sum + Number(o.approvedHours ?? o.requestedHours ?? 0), 0);
}

function parseShiftEndTimestamp(date: string, startTime: string, endTime: string, isOvernight?: boolean): Date {
  const baseStart = new Date(`${date}T${startTime}:00Z`);
  let baseEnd = new Date(`${date}T${endTime}:00Z`);
  if (isOvernight || baseEnd.getTime() <= baseStart.getTime()) {
    baseEnd = new Date(baseEnd.getTime() + 24 * 60 * 60 * 1000);
  }
  return baseEnd;
}

export function calculatePotentialOvertime(
  db: InMemoryMiniHrmsDb,
  organisationId: string,
  membershipId: string,
  date: string,
  overrides?: {
    dayType?: OvertimeDayType;
    actualStartAt?: string;
    actualEndAt?: string;
    approvedBreakMinutes?: number;
  }
) {
  const meta = getEmployeeAttendanceMeta(db, organisationId, membershipId);
  if (!meta) {
    throw new AttendanceDomainError(404, 'EMPLOYEE_NOT_FOUND', 'Employee membership not found in organisation');
  }
  const dayType: OvertimeDayType = overrides?.dayType || 'weekday';
  const rule = resolveEffectiveOvertimeRule(
    db,
    organisationId,
    date,
    meta.departmentId,
    meta.staffCategoryId,
    meta.staffCategory
  );
  const snapshot = getDayAttendanceAndRosterSnapshot(db, organisationId, membershipId, date);
  const assignedShift = snapshot.assignments[0]?.shift;
  const verifiedEvents = snapshot.events.filter(e => e.status === 'verified' || e.status === 'exception_approved');
  const checkInEvent = verifiedEvents.find(e => e.eventType === 'check_in');
  const checkOuts = verifiedEvents.filter(e => e.eventType === 'check_out');
  const checkOutEvent = checkOuts.length > 0 ? checkOuts[checkOuts.length - 1] : undefined;

  let breakMinutesFromEvents = 0;
  const breakStarts = verifiedEvents.filter(e => e.eventType === 'break_start');
  const breakEnds = verifiedEvents.filter(e => e.eventType === 'break_end');
  for (let i = 0; i < Math.min(breakStarts.length, breakEnds.length); i++) {
    const diff = new Date(breakEnds[i].clientTimestamp).getTime() - new Date(breakStarts[i].clientTimestamp).getTime();
    if (diff > 0) breakMinutesFromEvents += Math.round(diff / 60000);
  }

  const approvedBreakMinutes =
    overrides?.approvedBreakMinutes !== undefined ? Math.max(0, Number(overrides.approvedBreakMinutes)) : breakMinutesFromEvents;

  let rawMinutes = 0;
  let ineligibleReason: string | undefined;

  if (overrides?.actualStartAt && overrides?.actualEndAt) {
    const startMs = new Date(overrides.actualStartAt).getTime();
    const endMs = new Date(overrides.actualEndAt).getTime();
    if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs > startMs) {
      rawMinutes = Math.round((endMs - startMs) / 60000);
    }
  } else if (checkInEvent && checkOutEvent) {
    if (dayType === 'weekly_off' || dayType === 'holiday') {
      const startMs = new Date(checkInEvent.clientTimestamp).getTime();
      const endMs = new Date(checkOutEvent.clientTimestamp).getTime();
      if (endMs > startMs) rawMinutes = Math.round((endMs - startMs) / 60000);
    } else if (assignedShift) {
      const shiftEnd = parseShiftEndTimestamp(
        date,
        assignedShift.startTime,
        assignedShift.endTime,
        Boolean(assignedShift.isOvernight)
      );
      const outMs = new Date(checkOutEvent.clientTimestamp).getTime();
      if (outMs > shiftEnd.getTime()) {
        rawMinutes = Math.round((outMs - shiftEnd.getTime()) / 60000);
      }
    } else {
      // Never classify an unscheduled late punch on a weekday as payable overtime!
      ineligibleReason = 'No assigned weekday shift found; late checkout alone is not treated as payable overtime.';
    }
  } else {
    ineligibleReason = 'Verified check-in and check-out events are not both present for automatic computation.';
  }

  const netMinutes = Math.max(0, rawMinutes - approvedBreakMinutes);
  const meetsMinimumThreshold = netMinutes >= rule.minDurationMinutes && !ineligibleReason;
  const roundedMinutes = meetsMinimumThreshold
    ? roundMinutesByPolicy(netMinutes, rule.policy.roundingIntervalMinutes, rule.policy.roundingMode)
    : 0;
  const autoCalculatedHours = Math.round((roundedMinutes / 60) * 100) / 100;
  const ratePaisePerHour = rateForDayType(rule, dayType);
  const estimatedPayablePaise = Math.round(autoCalculatedHours * ratePaisePerHour);
  const payrollMonth = date.slice(0, 7);
  const monthlyUsedHours = getMonthlyOvertimeHoursUsed(db, organisationId, membershipId, payrollMonth);

  return {
    membershipId,
    date,
    dayType,
    assignedShift: assignedShift || null,
    existingEvents: verifiedEvents,
    rawMinutes,
    approvedBreakMinutes,
    netMinutes,
    meetsMinimumThreshold,
    ineligibleReason:
      ineligibleReason ||
      (!meetsMinimumThreshold && netMinutes > 0
        ? `Worked extra duration (${netMinutes} mins) is below policy minimum threshold (${rule.minDurationMinutes} mins).`
        : undefined),
    autoCalculatedHours,
    policyId: rule.policy.id,
    policyName: rule.policy.name,
    rateSource: rule.rateSource,
    ratePaisePerHour,
    estimatedPayablePaise,
    minDurationMinutes: rule.minDurationMinutes,
    roundingIntervalMinutes: rule.policy.roundingIntervalMinutes,
    roundingMode: rule.policy.roundingMode,
    monthlyUsedHours,
    monthlyMaxHours: rule.monthlyMaxHours,
  };
}

export function createOvertimeRequest(
  db: InMemoryMiniHrmsDb,
  organisationId: string,
  input: {
    membershipId: string;
    date: string;
    dayType?: OvertimeDayType;
    shiftId?: string;
    actualStartAt: string;
    actualEndAt: string;
    approvedBreakMinutes?: number;
    requestedHours?: number;
    reason: string;
    evidenceName?: string;
    evidenceMimeType?: string;
    evidenceDataUrl?: string;
    saveAsDraft?: boolean;
  },
  actor: AttendanceActorContext
): OvertimeRequest {
  const meta = getEmployeeAttendanceMeta(db, organisationId, input.membershipId);
  if (!meta) {
    throw new AttendanceDomainError(404, 'EMPLOYEE_NOT_FOUND', 'Employee membership not found in organisation');
  }
  if (!input.date || !/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    throw new AttendanceDomainError(400, 'INVALID_DATE', 'Date must be YYYY-MM-DD');
  }
  if (!input.actualStartAt || !input.actualEndAt) {
    throw new AttendanceDomainError(400, 'OVERTIME_WINDOW_REQUIRED', 'Actual overtime start and end times are required');
  }
  const startMs = new Date(input.actualStartAt).getTime();
  const endMs = new Date(input.actualEndAt).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
    throw new AttendanceDomainError(400, 'INVALID_OVERTIME_WINDOW', 'Overtime end time must be after overtime start time');
  }
  if (!String(input.reason || '').trim()) {
    throw new AttendanceDomainError(400, 'REASON_REQUIRED', 'Overtime justification reason is required');
  }

  const dayType: OvertimeDayType = input.dayType || 'weekday';
  const calc = calculatePotentialOvertime(db, organisationId, input.membershipId, input.date, {
    dayType,
    actualStartAt: input.actualStartAt,
    actualEndAt: input.actualEndAt,
    approvedBreakMinutes: input.approvedBreakMinutes,
  });

  const rule = resolveEffectiveOvertimeRule(
    db,
    organisationId,
    input.date,
    meta.departmentId,
    meta.staffCategoryId,
    meta.staffCategory
  );

  if (rule.policy.requireEvidence && !input.evidenceName && !input.evidenceDataUrl && !input.saveAsDraft) {
    throw new AttendanceDomainError(400, 'EVIDENCE_REQUIRED', 'Supporting overtime evidence attachment is required by policy');
  }

  const requestedHours =
    input.requestedHours !== undefined && Number(input.requestedHours) > 0
      ? Math.round(Number(input.requestedHours) * 100) / 100
      : calc.autoCalculatedHours;

  if (requestedHours <= 0) {
    throw new AttendanceDomainError(
      400,
      'BELOW_MINIMUM_DURATION',
      calc.ineligibleReason || `Requested overtime does not meet minimum policy duration (${rule.minDurationMinutes} mins)`
    );
  }

  const maxAllowedWindowHours = Math.round(((endMs - startMs - Math.max(0, Number(input.approvedBreakMinutes || 0)) * 60000) / 3600000) * 100) / 100;
  if (requestedHours > maxAllowedWindowHours + 0.25) {
    throw new AttendanceDomainError(
      400,
      'REQUESTED_HOURS_EXCEED_WINDOW',
      `Requested hours (${requestedHours}h) exceed actual overtime window (${maxAllowedWindowHours}h)`
    );
  }

  // Prevent overlapping duplicate OT submissions for same employee & date
  const overlap = db.overtimeRequests.find(
    o =>
      o.organisationId === organisationId &&
      o.membershipId === input.membershipId &&
      o.date === input.date &&
      o.status !== 'rejected' &&
      o.status !== 'cancelled' &&
      !(new Date(o.actualEndAt).getTime() <= startMs || new Date(o.actualStartAt).getTime() >= endMs)
  );
  if (overlap) {
    throw new AttendanceDomainError(
      409,
      'DUPLICATE_OVERTIME_REQUEST',
      `An overtime request (${overlap.status}) already covers this time window on ${input.date}`
    );
  }

  const payrollMonth = input.date.slice(0, 7);
  const usedHours = getMonthlyOvertimeHoursUsed(db, organisationId, input.membershipId, payrollMonth);
  if (usedHours + requestedHours > rule.monthlyMaxHours) {
    throw new AttendanceDomainError(
      400,
      'MONTHLY_OT_LIMIT_EXCEEDED',
      `Overtime limit exceeded: ${usedHours}h already logged + ${requestedHours}h exceeds monthly cap of ${rule.monthlyMaxHours}h`
    );
  }

  const shift =
    (input.shiftId ? db.shifts.find(s => s.id === input.shiftId && s.organisationId === organisationId) : null) ||
    calc.assignedShift;

  const ratePaisePerHour = rateForDayType(rule, dayType);
  const payablePaise = Math.round(requestedHours * ratePaisePerHour);
  const now = new Date().toISOString();
  const status = input.saveAsDraft ? 'draft' : 'submitted';

  const req: OvertimeRequest = {
    id: `ot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    organisationId,
    centreId: meta.centreId,
    departmentId: meta.departmentId,
    staffCategoryId: meta.staffCategoryId,
    staffCategory: meta.staffCategory,
    membershipId: input.membershipId,
    date: input.date,
    payrollMonth,
    dayType,
    shiftId: shift?.id,
    shiftName: shift?.name || 'Unscheduled / Extended Duty',
    assignedShiftEnd: shift?.endTime,
    actualStartAt: input.actualStartAt,
    actualEndAt: input.actualEndAt,
    approvedBreakMinutes: Math.max(0, Number(input.approvedBreakMinutes || 0)),
    autoCalculatedHours: calc.autoCalculatedHours,
    requestedHours,
    policyId: rule.policy.id,
    ratePaisePerHour,
    payablePaise,
    reason: String(input.reason).trim(),
    evidenceName: input.evidenceName,
    evidenceMimeType: input.evidenceMimeType,
    evidenceDataUrl: input.evidenceDataUrl,
    status,
    currentStageIndex: 0,
    approvalSteps: buildSteps(rule.policy),
    history: [
      {
        id: `hist-ot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        action: input.saveAsDraft ? 'SAVED_DRAFT' : 'SUBMITTED',
        actorMembershipId: actor.membershipId,
        actorPersonId: actor.personId,
        actorName: actor.fullName,
        comment: `${requestedHours}h ${dayType} OT (${String(input.reason).trim()})`,
        toStatus: status,
        timestamp: now,
      },
    ],
    createdAt: now,
    updatedAt: now,
  };

  db.overtimeRequests.unshift(req);
  db.logAudit({
    organisationId,
    entityType: 'overtime_request',
    entityId: req.id,
    action: 'CREATE',
    performedBy: actor.personId,
    newValues: {
      membershipId: req.membershipId,
      date: req.date,
      requestedHours: req.requestedHours,
      autoCalculatedHours: req.autoCalculatedHours,
      ratePaisePerHour: req.ratePaisePerHour,
      payablePaise: req.payablePaise,
      status: req.status,
    },
    reason: req.reason,
  });

  return req;
}

function maybeCreatePostReleaseSupplementaryAdjustment(
  db: InMemoryMiniHrmsDb,
  organisationId: string,
  req: OvertimeRequest,
  actor: AttendanceActorContext,
  reason: string
): SupplementaryPayrollAdjustment | null {
  const releasedRun = db.payrollRuns.find(
    r =>
      r.organisationId === organisationId &&
      r.payrollMonth === req.payrollMonth &&
      (r.status === 'released' || r.status === 'closed')
  );
  if (!releasedRun) return null;

  const approvedHours = Number(req.approvedHours ?? req.requestedHours);
  const amountPaise = Math.round(approvedHours * req.ratePaisePerHour);
  const existingAdj = req.supplementaryAdjustmentId
    ? db.supplementaryPayrollAdjustments.find(a => a.id === req.supplementaryAdjustmentId)
    : undefined;

  const now = new Date().toISOString();
  if (existingAdj && existingAdj.status !== 'paid') {
    existingAdj.overtimeHours = approvedHours;
    existingAdj.ratePaisePerHour = req.ratePaisePerHour;
    existingAdj.amountPaise = amountPaise;
    existingAdj.reason = reason;
    existingAdj.approvedBy = actor.membershipId;
    existingAdj.approvedAt = now;
    return existingAdj;
  }

  const adj: SupplementaryPayrollAdjustment = {
    id: `supp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    organisationId,
    membershipId: req.membershipId,
    payrollMonth: req.payrollMonth,
    releasedPayrollRunId: releasedRun.id,
    overtimeRequestId: req.id,
    overtimeHours: approvedHours,
    ratePaisePerHour: req.ratePaisePerHour,
    amountPaise,
    reason,
    status: 'approved',
    approvedBy: actor.membershipId,
    approvedAt: now,
    createdAt: now,
  };
  db.supplementaryPayrollAdjustments.unshift(adj);
  req.supplementaryAdjustmentId = adj.id;
  db.logAudit({
    organisationId,
    entityType: 'supplementary_payroll_adjustment',
    entityId: adj.id,
    action: 'CREATE',
    performedBy: actor.personId,
    newValues: adj,
    reason: `Post-release OT adjustment created without modifying locked run ${releasedRun.id}`,
  });
  return adj;
}

export function actOnOvertimeRequest(
  db: InMemoryMiniHrmsDb,
  organisationId: string,
  requestId: string,
  input: {
    action: 'submit' | 'start_review' | 'approve' | 'reject' | 'request_clarification' | 'cancel' | 'adjust_approved';
    approvedHours?: number;
    adjustmentReason?: string;
    comment?: string;
    reason?: string;
  },
  actor: AttendanceActorContext
): OvertimeRequest {
  const req = db.overtimeRequests.find(o => o.id === requestId && o.organisationId === organisationId);
  if (!req) {
    throw new AttendanceDomainError(404, 'OVERTIME_REQUEST_NOT_FOUND', 'Overtime request not found');
  }

  if (req.status === 'paid') {
    throw new AttendanceDomainError(
      409,
      'OVERTIME_ALREADY_PAID',
      'Overtime request has already been paid in a released payroll run and cannot be modified'
    );
  }

  const prevStatus = req.status;
  const now = new Date().toISOString();

  if (['start_review', 'approve', 'reject', 'request_clarification', 'adjust_approved'].includes(input.action)) {
    if (isSelfRequest(db, req.membershipId, actor)) {
      throw new AttendanceDomainError(
        403,
        'SELF_APPROVAL_FORBIDDEN',
        'Employees cannot approve, reject, or review their own overtime request'
      );
    }
  }

  if (input.action === 'submit') {
    if (req.status !== 'draft') {
      throw new AttendanceDomainError(400, 'INVALID_TRANSITION', 'Only draft overtime requests can be submitted');
    }
    req.status = 'submitted';
    req.updatedAt = now;
    appendHistory(req, {
      action: 'SUBMITTED',
      actorMembershipId: actor.membershipId,
      actorPersonId: actor.personId,
      actorName: actor.fullName,
      fromStatus: prevStatus,
      toStatus: req.status,
      comment: input.comment,
    });
    return req;
  }

  if (input.action === 'cancel') {
    if (req.status === 'approved' || req.status === 'cancelled') {
      throw new AttendanceDomainError(400, 'INVALID_TRANSITION', `Cannot cancel overtime request in status ${req.status}`);
    }
    req.status = 'cancelled';
    req.updatedAt = now;
    appendHistory(req, {
      action: 'CANCELLED',
      actorMembershipId: actor.membershipId,
      actorPersonId: actor.personId,
      actorName: actor.fullName,
      fromStatus: prevStatus,
      toStatus: req.status,
      comment: input.comment || input.reason || 'Cancelled by requester',
    });
    return req;
  }

  if (input.action === 'adjust_approved') {
    if (req.status !== 'approved') {
      throw new AttendanceDomainError(400, 'INVALID_TRANSITION', 'Only approved unpaid overtime requests can be adjusted');
    }
    const newHours = Number(input.approvedHours);
    if (!newHours || newHours <= 0) {
      throw new AttendanceDomainError(400, 'INVALID_APPROVED_HOURS', 'Adjusted overtime hours must be greater than zero');
    }
    const adjustmentReason = String(input.adjustmentReason || input.comment || input.reason || '').trim();
    if (!adjustmentReason) {
      throw new AttendanceDomainError(400, 'ADJUSTMENT_REASON_REQUIRED', 'A modification reason is required when editing approved overtime hours');
    }
    const prevHours = req.approvedHours ?? req.requestedHours;
    req.approvedHours = Math.round(newHours * 100) / 100;
    req.adjustmentReason = adjustmentReason;
    req.payablePaise = Math.round(req.approvedHours * req.ratePaisePerHour);
    req.updatedAt = now;
    const supp = maybeCreatePostReleaseSupplementaryAdjustment(db, organisationId, req, actor, adjustmentReason);
    appendHistory(req, {
      action: 'ADJUSTED_POST_APPROVAL',
      actorMembershipId: actor.membershipId,
      actorPersonId: actor.personId,
      actorName: actor.fullName,
      fromStatus: prevStatus,
      toStatus: req.status,
      comment: `Hours modified ${prevHours}h -> ${req.approvedHours}h: ${adjustmentReason}${supp ? ' (Supplementary Payroll Adjustment created)' : ''}`,
    });
    db.logAudit({
      organisationId,
      entityType: 'overtime_request',
      entityId: req.id,
      action: 'UPDATE',
      performedBy: actor.personId,
      oldValues: { approvedHours: prevHours },
      newValues: { approvedHours: req.approvedHours, payablePaise: req.payablePaise, supplementaryAdjustmentId: supp?.id },
      reason: adjustmentReason,
    });
    return req;
  }

  if (req.status === 'approved' || req.status === 'rejected' || req.status === 'cancelled') {
    throw new AttendanceDomainError(400, 'ALREADY_FINALISED', `Overtime request is already ${req.status}`);
  }

  if (input.action === 'start_review') {
    req.status = 'under_review';
    req.updatedAt = now;
    appendHistory(req, {
      action: 'UNDER_REVIEW',
      actorMembershipId: actor.membershipId,
      actorPersonId: actor.personId,
      actorName: actor.fullName,
      fromStatus: prevStatus,
      toStatus: req.status,
      comment: input.comment || 'Opened for review',
    });
    return req;
  }

  if (input.action === 'request_clarification') {
    const note = String(input.comment || input.reason || '').trim();
    if (!note) {
      throw new AttendanceDomainError(400, 'CLARIFICATION_NOTE_REQUIRED', 'Clarification note is required');
    }
    req.clarificationNote = note;
    req.status = 'under_review';
    req.updatedAt = now;
    appendHistory(req, {
      action: 'CLARIFICATION_REQUESTED',
      actorMembershipId: actor.membershipId,
      actorPersonId: actor.personId,
      actorName: actor.fullName,
      fromStatus: prevStatus,
      toStatus: req.status,
      comment: note,
    });
    return req;
  }

  if (input.action === 'reject') {
    const rejectionReason = String(input.reason || input.comment || '').trim();
    if (!rejectionReason) {
      throw new AttendanceDomainError(400, 'REJECTION_REASON_REQUIRED', 'A rejection reason is required');
    }
    req.status = 'rejected';
    req.rejectionReason = rejectionReason;
    if (req.approvalSteps[req.currentStageIndex]) {
      req.approvalSteps[req.currentStageIndex].status = 'rejected';
      req.approvalSteps[req.currentStageIndex].actorMembershipId = actor.membershipId;
      req.approvalSteps[req.currentStageIndex].actorName = actor.fullName;
      req.approvalSteps[req.currentStageIndex].comment = rejectionReason;
      req.approvalSteps[req.currentStageIndex].actedAt = now;
    }
    req.updatedAt = now;
    appendHistory(req, {
      action: 'REJECTED',
      actorMembershipId: actor.membershipId,
      actorPersonId: actor.personId,
      actorName: actor.fullName,
      fromStatus: prevStatus,
      toStatus: 'rejected',
      comment: rejectionReason,
    });
    db.logAudit({
      organisationId,
      entityType: 'overtime_request',
      entityId: req.id,
      action: 'UPDATE',
      performedBy: actor.personId,
      oldValues: { status: prevStatus },
      newValues: { status: 'rejected', rejectionReason },
      reason: rejectionReason,
    });
    return req;
  }

  // Approve (full or partial hours)
  const targetHours =
    input.approvedHours !== undefined
      ? Math.round(Number(input.approvedHours) * 100) / 100
      : req.approvedHours ?? req.requestedHours;

  if (!targetHours || targetHours <= 0) {
    throw new AttendanceDomainError(400, 'INVALID_APPROVED_HOURS', 'Approved overtime hours must be greater than zero');
  }

  const baselineHours = req.approvedHours ?? req.requestedHours;
  const hoursChanged = Math.abs(targetHours - baselineHours) > 0.001;
  const modReason = String(input.adjustmentReason || input.comment || '').trim();
  if (hoursChanged && !modReason) {
    throw new AttendanceDomainError(
      400,
      'ADJUSTMENT_REASON_REQUIRED',
      'A reason is mandatory when approving partial or modified overtime hours'
    );
  }

  // Validate against effective monthly cap
  const meta = getEmployeeAttendanceMeta(db, organisationId, req.membershipId);
  const rule = resolveEffectiveOvertimeRule(
    db,
    organisationId,
    req.date,
    meta?.departmentId || req.departmentId,
    meta?.staffCategoryId || req.staffCategoryId,
    meta?.staffCategory || req.staffCategory
  );
  const usedOtherHours = getMonthlyOvertimeHoursUsed(db, organisationId, req.membershipId, req.payrollMonth, req.id);
  if (usedOtherHours + targetHours > rule.monthlyMaxHours) {
    throw new AttendanceDomainError(
      400,
      'MONTHLY_OT_LIMIT_EXCEEDED',
      `Approved hours exceed monthly limit (${usedOtherHours}h + ${targetHours}h > ${rule.monthlyMaxHours}h)`
    );
  }

  req.approvedHours = targetHours;
  if (hoursChanged) req.adjustmentReason = modReason;
  req.payablePaise = Math.round(targetHours * req.ratePaisePerHour);

  const currentStep = req.approvalSteps[req.currentStageIndex];
  if (currentStep) {
    currentStep.status = 'approved';
    currentStep.actorMembershipId = actor.membershipId;
    currentStep.actorName = actor.fullName;
    currentStep.comment = modReason || input.comment;
    currentStep.actedAt = now;
  }

  const nextIdx = req.currentStageIndex + 1;
  if (nextIdx < req.approvalSteps.length) {
    req.currentStageIndex = nextIdx;
    req.status = 'under_review';
    req.updatedAt = now;
    appendHistory(req, {
      action: hoursChanged ? 'STAGE_PARTIALLY_APPROVED' : 'STAGE_APPROVED',
      actorMembershipId: actor.membershipId,
      actorPersonId: actor.personId,
      actorName: actor.fullName,
      fromStatus: prevStatus,
      toStatus: req.status,
      comment: modReason || input.comment || `Approved ${targetHours}h at stage ${nextIdx} of ${req.approvalSteps.length}`,
    });
    return req;
  }

  // Final approval
  const org = db.organisations.find(o => o.id === organisationId);
  const orgCode = org?.code || 'ORG';
  const seqNum = String(db.overtimeRequests.filter(o => o.organisationId === organisationId && o.approvalReference).length + 1).padStart(3, '0');
  req.approvalReference = req.approvalReference || `OT-${orgCode}-${req.payrollMonth.replace('-', '')}-${seqNum}`;
  req.status = 'approved';
  req.approvedBy = actor.membershipId;
  req.approvedByName = actor.fullName;
  req.approvedAt = now;
  req.updatedAt = now;

  // Check post-release payroll run
  const supp = maybeCreatePostReleaseSupplementaryAdjustment(
    db,
    organisationId,
    req,
    actor,
    modReason || `Post-release approved overtime (${targetHours}h)`
  );

  appendHistory(req, {
    action: hoursChanged ? 'PARTIALLY_APPROVED' : 'APPROVED',
    actorMembershipId: actor.membershipId,
    actorPersonId: actor.personId,
    actorName: actor.fullName,
    fromStatus: prevStatus,
    toStatus: 'approved',
    comment: `${targetHours}h approved (${req.approvalReference})${modReason ? `: ${modReason}` : ''}${supp ? ' — routed to Supplementary Payroll Adjustment' : ''}`,
  });

  db.logAudit({
    organisationId,
    entityType: 'overtime_request',
    entityId: req.id,
    action: 'UPDATE',
    performedBy: actor.personId,
    oldValues: { status: prevStatus, requestedHours: req.requestedHours },
    newValues: {
      status: 'approved',
      approvedHours: req.approvedHours,
      payablePaise: req.payablePaise,
      approvalReference: req.approvalReference,
      supplementaryAdjustmentId: supp?.id,
    },
    reason: modReason || req.reason,
  });

  return req;
}

export function hydrateOvertimeRequest(db: InMemoryMiniHrmsDb, req: OvertimeRequest) {
  const meta = getEmployeeAttendanceMeta(db, req.organisationId, req.membershipId);
  const snapshot = getDayAttendanceAndRosterSnapshot(db, req.organisationId, req.membershipId, req.date);
  const currentStep = req.approvalSteps[req.currentStageIndex];
  const org = db.organisations.find(o => o.id === req.organisationId);
  const policy = db.overtimePolicies.find(p => p.id === req.policyId);
  return {
    ...req,
    organisationName: org?.name,
    employeeName: meta?.fullName || req.membershipId,
    staffCode: meta?.staffCode,
    designation: meta?.designation,
    centreName: meta?.centreName,
    departmentName: meta?.departmentName,
    staffCategory: meta?.staffCategory || req.staffCategory,
    policyName: policy?.name,
    currentApproverRole: currentStep?.approverRole || null,
    rosterAndEvents: snapshot,
  };
}
