import {
  ApproverRoleType,
  AttendanceDailySummary,
  AttendanceRegularisationPolicy,
  AttendanceRegularisationRequest,
  MissedAttendanceEventType,
  WorkflowApprovalStep,
  WorkflowAuditEntry,
} from '@minihrms/types';
import { InMemoryMiniHrmsDb } from '@minihrms/database';
import { AttendanceDomainError } from './errors';

export interface AttendanceActorContext {
  userId?: string;
  personId: string;
  membershipId: string;
  fullName: string;
  roles: string[];
  permissions: string[];
}

export interface EmployeeAttendanceMeta {
  membershipId: string;
  organisationId: string;
  personId: string;
  userId?: string;
  fullName: string;
  staffCode: string;
  designation: string;
  centreId?: string;
  centreName?: string;
  departmentId?: string;
  departmentName?: string;
  staffCategoryId?: string;
  staffCategory?: string;
  rbacRoles: string[];
}

function inferDepartmentForMembership(db: InMemoryMiniHrmsDb, membership: any, organisationId: string): { id?: string; name?: string } {
  const orgDepts = db.departments.filter(d => d.organisationId === organisationId);
  if (membership.departmentId) {
    const exact = orgDepts.find(d => d.id === membership.departmentId);
    if (exact) return { id: exact.id, name: exact.name };
  }

  const cat = membership.staffCategoryId
    ? db.staffCategories.find(c => c.id === membership.staffCategoryId || c.templateId === membership.staffCategoryId)
    : undefined;
  const catCode = String(cat?.code || '').toUpperCase();
  const desig = String(membership.designation || '').toLowerCase();

  let matched: any;
  if (desig.includes('ot') || desig.includes('surgeon') || catCode === 'DOCTOR_FELLOW_PG') {
    matched = orgDepts.find(d => /ot|surg/i.test(d.code) || /operation theatre|surgical/i.test(d.name));
  }
  if (!matched && (catCode === 'NURSING' || desig.includes('nurse'))) {
    matched = orgDepts.find(d => /nurs/i.test(d.code) || /nursing/i.test(d.name));
  }
  if (!matched && (desig.includes('lab') || desig.includes('pathology') || desig.includes('biochemist'))) {
    matched = orgDepts.find(d => /lab|path/i.test(d.code) || /diagnostic|pathology/i.test(d.name));
  }
  if (!matched && (catCode === 'ACCOUNTANT' || desig.includes('payroll') || desig.includes('accountant'))) {
    matched = orgDepts.find(d => /fin|payroll|acc/i.test(d.code) || /finance|payroll|accounts/i.test(d.name));
  }
  if (!matched && desig.includes('hr')) {
    matched = orgDepts.find(d => /hr/i.test(d.code) || /human resources/i.test(d.name));
  }
  if (!matched) {
    matched = orgDepts.find(d => d.centreId === membership.primaryCentreId) || orgDepts[0];
  }
  return matched ? { id: matched.id, name: matched.name } : {};
}

export function getEmployeeAttendanceMeta(
  db: InMemoryMiniHrmsDb,
  organisationId: string,
  membershipId: string
): EmployeeAttendanceMeta | null {
  const m = db.memberships.find(mem => mem.id === membershipId && mem.organisationId === organisationId);
  if (!m) {
    if (membershipId === `mem-superadmin-${organisationId}`) {
      const person = db.persons.find(p => p.id === 'person-superadmin' || p.userId === 'user-superadmin');
      return {
        membershipId,
        organisationId,
        personId: person?.id || 'person-superadmin',
        userId: person?.userId || 'user-superadmin',
        fullName: person ? `${person.firstName || ''} ${person.lastName || ''}`.trim() || 'Platform Super Admin' : 'Platform Super Admin',
        staffCode: 'PLATFORM-ADMIN',
        designation: 'Platform Super Admin',
        rbacRoles: ['Platform Super Admin'],
      };
    }
    return null;
  }
  const person = db.persons.find(p => p.id === m.personId);
  const centre = m.primaryCentreId ? db.centres.find(ct => ct.id === m.primaryCentreId) : undefined;
  const dept = inferDepartmentForMembership(db, m, organisationId);
  const cat = m.staffCategoryId
    ? db.staffCategories.find(c => c.id === m.staffCategoryId || c.templateId === m.staffCategoryId)
    : undefined;
  const rbacRoles = db.membershipRoles.filter(r => r.membershipId === m.id).map(r => r.roleName);

  return {
    membershipId: m.id,
    organisationId,
    personId: m.personId,
    userId: person?.userId,
    fullName: `${person?.firstName || ''} ${person?.lastName || ''}`.trim() || m.staffCode,
    staffCode: m.staffCode,
    designation: m.designation || 'Staff Member',
    centreId: m.primaryCentreId,
    centreName: centre?.name,
    departmentId: dept.id,
    departmentName: dept.name,
    staffCategoryId: m.staffCategoryId,
    staffCategory: cat?.name,
    rbacRoles,
  };
}

export function isSelfRequest(
  db: InMemoryMiniHrmsDb,
  targetMembershipId: string,
  actor: AttendanceActorContext
): boolean {
  if (!targetMembershipId) return false;
  if (targetMembershipId === actor.membershipId) return true;
  const targetMembership = db.memberships.find(m => m.id === targetMembershipId);
  if (!targetMembership) return false;
  if (actor.personId && targetMembership.personId === actor.personId) return true;
  if (actor.userId) {
    const person = db.persons.find(p => p.id === targetMembership.personId);
    if (person?.userId && person.userId === actor.userId) return true;
  }
  return false;
}

export function toDateOnly(isoOrDate: string): string {
  return String(isoOrDate || '').slice(0, 10);
}

export function getRegularisationPolicy(
  db: InMemoryMiniHrmsDb,
  organisationId: string
): AttendanceRegularisationPolicy {
  const existing = db.attendanceRegularisationPolicies.find(
    p => p.organisationId === organisationId && p.isActive
  );
  if (existing) {
    return {
      ...existing,
      approvalStages: [...(existing.approvalStages || ['hr'])],
      updatePayrollOnApproval: existing.updatePayrollOnApproval !== false,
      isActive: Boolean(existing.isActive),
    };
  }
  const fallback: AttendanceRegularisationPolicy = {
    id: `reg-pol-${organisationId}`,
    organisationId,
    approvalMode: 'single',
    approvalStages: ['hr'],
    updatePayrollOnApproval: true,
    effectiveFrom: '2026-11-01',
    isActive: true,
    updatedBy: 'system',
    updatedAt: new Date().toISOString(),
  };
  db.attendanceRegularisationPolicies.push(fallback);
  return fallback;
}

export function updateRegularisationPolicy(
  db: InMemoryMiniHrmsDb,
  organisationId: string,
  input: {
    approvalMode: 'single' | 'multi';
    approvalStages: ApproverRoleType[];
    updatePayrollOnApproval?: boolean;
  },
  actor: AttendanceActorContext
): AttendanceRegularisationPolicy {
  const stages: ApproverRoleType[] =
    Array.isArray(input.approvalStages) && input.approvalStages.length > 0
      ? input.approvalStages
      : ['hr'];
  const effectiveStages = input.approvalMode === 'single' ? [stages[0]] : stages;

  for (const p of db.attendanceRegularisationPolicies) {
    if (p.organisationId === organisationId) p.isActive = false;
  }

  const now = new Date().toISOString();
  const updated: AttendanceRegularisationPolicy = {
    id: `reg-pol-${Date.now()}`,
    organisationId,
    approvalMode: input.approvalMode === 'multi' ? 'multi' : 'single',
    approvalStages: effectiveStages,
    updatePayrollOnApproval: input.updatePayrollOnApproval !== false,
    effectiveFrom: now.slice(0, 10),
    isActive: true,
    updatedBy: actor.membershipId,
    updatedAt: now,
  };
  db.attendanceRegularisationPolicies.push(updated);
  db.logAudit({
    organisationId,
    entityType: 'attendance_regularisation_policy',
    entityId: updated.id,
    action: 'UPDATE',
    performedBy: actor.personId,
    newValues: updated,
    reason: 'Updated missed attendance regularisation hierarchy policy',
  });
  return updated;
}

export function getDayAttendanceAndRosterSnapshot(
  db: InMemoryMiniHrmsDb,
  organisationId: string,
  membershipId: string,
  date: string
) {
  const assignments = db.assignments
    .filter(a => a.membershipId === membershipId && a.date === date)
    .map(a => {
      const shift = db.shifts.find(s => s.id === a.shiftId && s.organisationId === organisationId);
      return shift ? { ...a, shift } : null;
    })
    .filter(Boolean);

  const events = db.attendanceEvents
    .filter(
      e =>
        e.organisationId === organisationId &&
        e.membershipId === membershipId &&
        toDateOnly(e.clientTimestamp || e.serverTimestamp) === date
    )
    .sort((a, b) => String(a.clientTimestamp).localeCompare(String(b.clientTimestamp)));

  const summary = db.attendanceDailySummaries.find(
    s => s.organisationId === organisationId && s.membershipId === membershipId && s.date === date
  );

  const leave = db.leaveRequests.find(
    l =>
      l.organisationId === organisationId &&
      l.membershipId === membershipId &&
      l.status === 'approved' &&
      l.startDate <= date &&
      l.endDate >= date
  );

  return { assignments, events, summary: summary || null, approvedLeave: leave || null };
}

export function recalculateDailySummary(
  db: InMemoryMiniHrmsDb,
  organisationId: string,
  membershipId: string,
  date: string,
  regularisationRequestId?: string,
  updatePayrollOnApproval: boolean = true
): AttendanceDailySummary {
  const meta = getEmployeeAttendanceMeta(db, organisationId, membershipId);
  const events = db.attendanceEvents
    .filter(
      e =>
        e.organisationId === organisationId &&
        e.membershipId === membershipId &&
        toDateOnly(e.clientTimestamp || e.serverTimestamp) === date &&
        (e.status === 'verified' || e.status === 'exception_approved')
    )
    .sort((a, b) => String(a.clientTimestamp).localeCompare(String(b.clientTimestamp)));

  const checkIn = events.find(e => e.eventType === 'check_in');
  const checkOuts = events.filter(e => e.eventType === 'check_out');
  const checkOut = checkOuts.length > 0 ? checkOuts[checkOuts.length - 1] : undefined;

  let totalWorkedMinutes = 0;
  if (checkIn && checkOut) {
    const startMs = new Date(checkIn.clientTimestamp).getTime();
    const endMs = new Date(checkOut.clientTimestamp).getTime();
    if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs > startMs) {
      totalWorkedMinutes = Math.round((endMs - startMs) / 60000);
    }
  }

  const hasRegularizedEvent = events.some(e => Boolean(e.isRegularized || e.regularisationRequestId));
  let status: AttendanceDailySummary['status'] = 'absent';
  if (checkIn && checkOut) {
    status = hasRegularizedEvent ? 'regularized' : 'present';
  } else if (checkIn || checkOut) {
    status = 'partial';
  }

  const existing = db.attendanceDailySummaries.find(
    s => s.organisationId === organisationId && s.membershipId === membershipId && s.date === date
  );

  let payableValue = status === 'present' || status === 'regularized' ? 1 : status === 'partial' ? 0.5 : 0;
  if (hasRegularizedEvent && !updatePayrollOnApproval) {
    payableValue = existing ? existing.payrollPayableDayValue : 0;
  }

  const now = new Date().toISOString();
  const next: AttendanceDailySummary = {
    id: existing?.id || `sum-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    organisationId,
    membershipId,
    centreId: meta?.centreId,
    departmentId: meta?.departmentId,
    date,
    status,
    checkInAt: checkIn?.clientTimestamp,
    checkOutAt: checkOut?.clientTimestamp,
    totalWorkedMinutes,
    isRegularized: hasRegularizedEvent,
    regularisationRequestId: regularisationRequestId || existing?.regularisationRequestId,
    payrollPayableDayValue: payableValue,
    updatedAt: now,
  };

  if (existing) {
    Object.assign(existing, next);
  } else {
    db.attendanceDailySummaries.push(next);
  }
  return next;
}

function buildRegularisationSteps(policy: AttendanceRegularisationPolicy): WorkflowApprovalStep[] {
  const stages = policy.approvalMode === 'single' ? [policy.approvalStages[0] || 'hr'] : policy.approvalStages;
  return stages.map((role, idx) => ({
    stageOrder: idx,
    approverRole: role,
    status: 'pending',
  }));
}

function appendRegularisationHistory(
  req: AttendanceRegularisationRequest,
  entry: Omit<WorkflowAuditEntry, 'id' | 'timestamp'>
) {
  req.history.push({
    id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    ...entry,
  });
}

function eventsOverlap(a: MissedAttendanceEventType, b: MissedAttendanceEventType): boolean {
  return a === 'both' || b === 'both' || a === b;
}

export function createRegularisationRequest(
  db: InMemoryMiniHrmsDb,
  organisationId: string,
  input: {
    membershipId: string;
    attendanceDate: string;
    missedEvent: MissedAttendanceEventType;
    requestedCheckInAt?: string;
    requestedCheckOutAt?: string;
    reason: string;
    approverMessage?: string;
    attachmentName?: string;
    attachmentMimeType?: string;
    attachmentDataUrl?: string;
    saveAsDraft?: boolean;
    initiatedByAdmin?: boolean;
    autoApproveOnAdminInitiate?: boolean;
  },
  actor: AttendanceActorContext
): AttendanceRegularisationRequest {
  const meta = getEmployeeAttendanceMeta(db, organisationId, input.membershipId);
  if (!meta) {
    throw new AttendanceDomainError(404, 'EMPLOYEE_NOT_FOUND', 'Employee membership not found in organisation');
  }
  if (!input.attendanceDate || !/^\d{4}-\d{2}-\d{2}$/.test(input.attendanceDate)) {
    throw new AttendanceDomainError(400, 'INVALID_DATE', 'Attendance date must be in YYYY-MM-DD format');
  }
  if (!['check_in', 'check_out', 'both'].includes(input.missedEvent)) {
    throw new AttendanceDomainError(400, 'INVALID_MISSED_EVENT', 'Missed event must be check_in, check_out, or both');
  }
  if (!String(input.reason || '').trim()) {
    throw new AttendanceDomainError(400, 'REASON_REQUIRED', 'Reason is required for attendance approval request');
  }
  if ((input.missedEvent === 'check_in' || input.missedEvent === 'both') && !input.requestedCheckInAt) {
    throw new AttendanceDomainError(400, 'CHECK_IN_TIME_REQUIRED', 'Requested check-in time is required');
  }
  if ((input.missedEvent === 'check_out' || input.missedEvent === 'both') && !input.requestedCheckOutAt) {
    throw new AttendanceDomainError(400, 'CHECK_OUT_TIME_REQUIRED', 'Requested check-out time is required');
  }

  // Prevent duplicate active/approved requests for the same missing event on the same date
  const duplicate = db.attendanceRegularisationRequests.find(
    r =>
      r.organisationId === organisationId &&
      r.membershipId === input.membershipId &&
      r.attendanceDate === input.attendanceDate &&
      r.status !== 'rejected' &&
      r.status !== 'cancelled' &&
      eventsOverlap(r.missedEvent, input.missedEvent)
  );
  if (duplicate) {
    throw new AttendanceDomainError(
      409,
      'DUPLICATE_REGULARISATION_REQUEST',
      `An active or approved missed attendance request (${duplicate.missedEvent}) already exists for ${input.attendanceDate}`
    );
  }

  const policy = getRegularisationPolicy(db, organisationId);
  const now = new Date().toISOString();
  const status = input.saveAsDraft ? 'draft' : 'submitted';
  const req: AttendanceRegularisationRequest = {
    id: `reg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    organisationId,
    centreId: meta.centreId,
    departmentId: meta.departmentId,
    membershipId: input.membershipId,
    attendanceDate: input.attendanceDate,
    missedEvent: input.missedEvent,
    requestedCheckInAt: input.requestedCheckInAt,
    requestedCheckOutAt: input.requestedCheckOutAt,
    reason: String(input.reason).trim(),
    approverMessage: input.approverMessage ? String(input.approverMessage).trim() : undefined,
    attachmentName: input.attachmentName,
    attachmentMimeType: input.attachmentMimeType,
    attachmentDataUrl: input.attachmentDataUrl,
    status,
    currentStageIndex: 0,
    approvalSteps: buildRegularisationSteps(policy),
    history: [
      {
        id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        action: input.saveAsDraft ? 'SAVED_DRAFT' : input.initiatedByAdmin ? 'ADMIN_INITIATED' : 'SUBMITTED',
        actorMembershipId: actor.membershipId,
        actorPersonId: actor.personId,
        actorName: actor.fullName,
        comment: String(input.reason).trim(),
        toStatus: status,
        timestamp: now,
      },
    ],
    correctionEventIds: [],
    initiatedByAdmin: Boolean(input.initiatedByAdmin),
    createdAt: now,
    updatedAt: now,
  };

  // NOTE: Submitting MUST NOT mark employee present or create attendance events!
  db.attendanceRegularisationRequests.unshift(req);
  db.logAudit({
    organisationId,
    entityType: 'attendance_regularisation_request',
    entityId: req.id,
    action: 'CREATE',
    performedBy: actor.personId,
    newValues: {
      membershipId: req.membershipId,
      attendanceDate: req.attendanceDate,
      missedEvent: req.missedEvent,
      status: req.status,
      initiatedByAdmin: req.initiatedByAdmin,
    },
    reason: req.reason,
  });

  if (input.initiatedByAdmin && input.autoApproveOnAdminInitiate && !input.saveAsDraft) {
    return actOnRegularisationRequest(
      db,
      organisationId,
      req.id,
      { action: 'approve', comment: 'Authorised admin-initiated attendance correction' },
      actor
    );
  }

  return req;
}

function finaliseRegularisationApproval(
  db: InMemoryMiniHrmsDb,
  organisationId: string,
  req: AttendanceRegularisationRequest,
  actor: AttendanceActorContext,
  comment?: string
): { createdEventIds: string[]; summary: AttendanceDailySummary } {
  const policy = getRegularisationPolicy(db, organisationId);
  const now = new Date().toISOString();
  const meta = getEmployeeAttendanceMeta(db, organisationId, req.membershipId);
  const centreGeo =
    db.geofences.find(g => g.organisationId === organisationId && g.centreId === meta?.centreId) ||
    db.geofences.find(g => g.organisationId === organisationId);

  const createdEventIds: string[] = [];
  const createEvent = (eventType: 'check_in' | 'check_out', timestamp: string) => {
    const evt = {
      id: `att-reg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      organisationId,
      membershipId: req.membershipId,
      geofenceId: centreGeo?.id,
      eventType,
      clientTimestamp: timestamp,
      serverTimestamp: now,
      latitude: centreGeo?.latitude ?? 0,
      longitude: centreGeo?.longitude ?? 0,
      accuracy: 0,
      calculatedDistance: 0,
      status: 'exception_approved',
      riskFlags: ['regularized_approved'],
      isRegularized: true,
      regularisationRequestId: req.id,
      approvedBy: actor.membershipId,
      approvedAt: now,
      createdAt: now,
    };
    db.attendanceEvents.unshift(evt);
    createdEventIds.push(evt.id);

    db.attendanceCorrections.push({
      id: `corr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      organisationId,
      attendanceEventId: evt.id,
      originalStatus: 'missing',
      newStatus: 'exception_approved',
      reason: comment ? `${req.reason} (Approver note: ${comment})` : req.reason,
      correctedBy: actor.personId,
      approvedByMembershipId: actor.membershipId,
      regularisationRequestId: req.id,
      correctedAt: now,
    });
  };

  // Preserve original attendance events; append authorised correction events cleanly
  if ((req.missedEvent === 'check_in' || req.missedEvent === 'both') && req.requestedCheckInAt) {
    createEvent('check_in', req.requestedCheckInAt);
  }
  if ((req.missedEvent === 'check_out' || req.missedEvent === 'both') && req.requestedCheckOutAt) {
    createEvent('check_out', req.requestedCheckOutAt);
  }

  const summary = recalculateDailySummary(
    db,
    organisationId,
    req.membershipId,
    req.attendanceDate,
    req.id,
    policy.updatePayrollOnApproval
  );

  return { createdEventIds, summary };
}

export function actOnRegularisationRequest(
  db: InMemoryMiniHrmsDb,
  organisationId: string,
  requestId: string,
  input: {
    action: 'submit' | 'start_review' | 'approve' | 'reject' | 'request_clarification' | 'resubmit' | 'cancel';
    comment?: string;
    reason?: string;
    requestedCheckInAt?: string;
    requestedCheckOutAt?: string;
    approverMessage?: string;
    attachmentName?: string;
    attachmentDataUrl?: string;
  },
  actor: AttendanceActorContext
): AttendanceRegularisationRequest {
  const req = db.attendanceRegularisationRequests.find(
    r => r.id === requestId && r.organisationId === organisationId
  );
  if (!req) {
    throw new AttendanceDomainError(404, 'REQUEST_NOT_FOUND', 'Attendance regularisation request not found');
  }

  const now = new Date().toISOString();
  const prevStatus = req.status;

  if (['start_review', 'approve', 'reject', 'request_clarification'].includes(input.action)) {
    if (isSelfRequest(db, req.membershipId, actor)) {
      throw new AttendanceDomainError(
        403,
        'SELF_APPROVAL_FORBIDDEN',
        'Employees cannot approve, reject, or review their own missed attendance request'
      );
    }
  }

  if (input.action === 'submit') {
    if (req.status !== 'draft') {
      throw new AttendanceDomainError(400, 'INVALID_TRANSITION', 'Only draft requests can be submitted');
    }
    req.status = 'submitted';
    req.updatedAt = now;
    appendRegularisationHistory(req, {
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
      throw new AttendanceDomainError(400, 'INVALID_TRANSITION', `Cannot cancel a request that is already ${req.status}`);
    }
    req.status = 'cancelled';
    req.updatedAt = now;
    appendRegularisationHistory(req, {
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

  if (input.action === 'resubmit') {
    if (req.status !== 'clarification_required' && req.status !== 'draft') {
      throw new AttendanceDomainError(400, 'INVALID_TRANSITION', 'Only draft or clarification-required requests can be resubmitted');
    }
    if (input.requestedCheckInAt) req.requestedCheckInAt = input.requestedCheckInAt;
    if (input.requestedCheckOutAt) req.requestedCheckOutAt = input.requestedCheckOutAt;
    if (input.reason) req.reason = input.reason.trim();
    if (input.approverMessage !== undefined) req.approverMessage = input.approverMessage;
    if (input.attachmentName) req.attachmentName = input.attachmentName;
    if (input.attachmentDataUrl) req.attachmentDataUrl = input.attachmentDataUrl;
    req.clarificationNote = undefined;
    req.status = 'submitted';
    req.updatedAt = now;
    appendRegularisationHistory(req, {
      action: 'RESUBMITTED',
      actorMembershipId: actor.membershipId,
      actorPersonId: actor.personId,
      actorName: actor.fullName,
      fromStatus: prevStatus,
      toStatus: req.status,
      comment: input.comment || 'Updated with requested clarification',
    });
    return req;
  }

  if (req.status === 'approved' || req.status === 'rejected' || req.status === 'cancelled') {
    throw new AttendanceDomainError(400, 'ALREADY_FINALISED', `Request is already ${req.status}`);
  }

  if (input.action === 'start_review') {
    req.status = 'under_review';
    req.updatedAt = now;
    appendRegularisationHistory(req, {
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
      throw new AttendanceDomainError(400, 'CLARIFICATION_NOTE_REQUIRED', 'Please enter clarification details for the employee');
    }
    req.status = 'clarification_required';
    req.clarificationNote = note;
    if (req.approvalSteps[req.currentStageIndex]) {
      req.approvalSteps[req.currentStageIndex].status = 'clarification_required';
      req.approvalSteps[req.currentStageIndex].actorMembershipId = actor.membershipId;
      req.approvalSteps[req.currentStageIndex].actorName = actor.fullName;
      req.approvalSteps[req.currentStageIndex].comment = note;
      req.approvalSteps[req.currentStageIndex].actedAt = now;
    }
    req.updatedAt = now;
    appendRegularisationHistory(req, {
      action: 'CLARIFICATION_REQUIRED',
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
      throw new AttendanceDomainError(400, 'REJECTION_REASON_REQUIRED', 'A reason is required to reject a missed attendance request');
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
    appendRegularisationHistory(req, {
      action: 'REJECTED',
      actorMembershipId: actor.membershipId,
      actorPersonId: actor.personId,
      actorName: actor.fullName,
      fromStatus: prevStatus,
      toStatus: req.status,
      comment: rejectionReason,
    });
    db.logAudit({
      organisationId,
      entityType: 'attendance_regularisation_request',
      entityId: req.id,
      action: 'UPDATE',
      performedBy: actor.personId,
      oldValues: { status: prevStatus },
      newValues: { status: 'rejected', rejectionReason },
      reason: rejectionReason,
    });
    return req;
  }

  // Approve current stage
  const currentStep = req.approvalSteps[req.currentStageIndex];
  if (currentStep) {
    currentStep.status = 'approved';
    currentStep.actorMembershipId = actor.membershipId;
    currentStep.actorName = actor.fullName;
    currentStep.comment = input.comment;
    currentStep.actedAt = now;
  }

  const nextIdx = req.currentStageIndex + 1;
  if (nextIdx < req.approvalSteps.length) {
    req.currentStageIndex = nextIdx;
    req.status = 'under_review';
    req.updatedAt = now;
    appendRegularisationHistory(req, {
      action: 'STAGE_APPROVED',
      actorMembershipId: actor.membershipId,
      actorPersonId: actor.personId,
      actorName: actor.fullName,
      fromStatus: prevStatus,
      toStatus: req.status,
      comment: input.comment || `Approved stage ${nextIdx} of ${req.approvalSteps.length}`,
    });
    return req;
  }

  // Final approval reached -> create attendance correction + recalculate summary
  const { createdEventIds } = finaliseRegularisationApproval(db, organisationId, req, actor, input.comment);
  req.status = 'approved';
  req.approvedBy = actor.membershipId;
  req.approvedByName = actor.fullName;
  req.approvedAt = now;
  req.correctionEventIds = createdEventIds;
  req.updatedAt = now;
  appendRegularisationHistory(req, {
    action: 'APPROVED',
    actorMembershipId: actor.membershipId,
    actorPersonId: actor.personId,
    actorName: actor.fullName,
    fromStatus: prevStatus,
    toStatus: 'approved',
    comment: input.comment || 'Attendance correction authorised and summary recalculated',
  });
  db.logAudit({
    organisationId,
    entityType: 'attendance_regularisation_request',
    entityId: req.id,
    action: 'CORRECT',
    performedBy: actor.personId,
    oldValues: { status: prevStatus },
    newValues: { status: 'approved', correctionEventIds: createdEventIds },
    reason: input.comment || req.reason,
  });
  return req;
}

export function hydrateRegularisationRequest(db: InMemoryMiniHrmsDb, req: AttendanceRegularisationRequest) {
  const meta = getEmployeeAttendanceMeta(db, req.organisationId, req.membershipId);
  const snapshot = getDayAttendanceAndRosterSnapshot(db, req.organisationId, req.membershipId, req.attendanceDate);
  const currentStep = req.approvalSteps[req.currentStageIndex];
  const org = db.organisations.find(o => o.id === req.organisationId);
  return {
    ...req,
    organisationName: org?.name,
    employeeName: meta?.fullName || req.membershipId,
    staffCode: meta?.staffCode,
    designation: meta?.designation,
    centreName: meta?.centreName,
    departmentName: meta?.departmentName,
    staffCategory: meta?.staffCategory,
    currentApproverRole: currentStep?.approverRole || null,
    rosterAndEvents: snapshot,
  };
}
