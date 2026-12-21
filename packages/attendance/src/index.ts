import {
  AttendanceEvent,
  Geofence,
  AttendanceEventType,
  OvertimeDayType,
} from '@minihrms/types';
import { InMemoryMiniHrmsDb } from '@minihrms/database';
import { verifyGeofenceLocation } from '@minihrms/geofencing';
import { AttendanceDomainError } from './errors';
import {
  AttendanceActorContext,
  actOnRegularisationRequest,
  createRegularisationRequest,
  getDayAttendanceAndRosterSnapshot,
  getEmployeeAttendanceMeta,
  getRegularisationPolicy,
  hydrateRegularisationRequest,
  recalculateDailySummary,
  toDateOnly,
  updateRegularisationPolicy,
} from './regularisation';
import {
  actOnOvertimeRequest,
  calculatePotentialOvertime,
  createOrUpdateOvertimePolicy,
  createOvertimeRequest,
  getMonthlyOvertimeHoursUsed,
  getOvertimePolicies,
  hydrateOvertimeRequest,
  resolveEffectiveOvertimeRule,
} from './overtime';

export { AttendanceDomainError, getEmployeeAttendanceMeta, hydrateRegularisationRequest, hydrateOvertimeRequest };
export type { AttendanceActorContext };

export interface AttendancePunchInput {
  membershipId: string;
  eventType: AttendanceEventType;
  latitude: number;
  longitude: number;
  accuracy: number;
  clientTimestamp: string;
  selfieBase64?: string;
  shiftAssignmentId?: string;
  centreId?: string;
}

export class AttendanceService {
  constructor(private db: InMemoryMiniHrmsDb) {}

  public getGeofences(organisationId: string): Geofence[] {
    return this.db.geofences
      .filter(g => g.organisationId === organisationId)
      .map(g => ({
        id: g.id,
        organisationId: g.organisationId,
        centreId: g.centreId,
        name: g.name,
        latitude: g.latitude,
        longitude: g.longitude,
        radiusMeters: g.radiusMeters,
        toleranceMeters: g.toleranceMeters,
        maxAccuracyThreshold: g.maxAccuracyThreshold,
        selfieRequired: Boolean(g.selfieRequired),
        isActive: Boolean(g.isActive),
        createdAt: g.createdAt,
      }));
  }

  public createGeofence(organisationId: string, input: Omit<Geofence, 'id' | 'organisationId' | 'createdAt'>): Geofence {
    const geofence: Geofence = {
      id: `geo-${Date.now()}`,
      organisationId,
      centreId: input.centreId,
      name: input.name,
      latitude: input.latitude,
      longitude: input.longitude,
      radiusMeters: input.radiusMeters,
      toleranceMeters: input.toleranceMeters,
      maxAccuracyThreshold: input.maxAccuracyThreshold,
      selfieRequired: input.selfieRequired,
      isActive: input.isActive,
      createdAt: new Date().toISOString(),
    };

    this.db.geofences.push({
      ...geofence,
      selfieRequired: geofence.selfieRequired ? 1 : 0,
      isActive: geofence.isActive ? 1 : 0,
    });

    return geofence;
  }

  public processPunch(organisationId: string, input: AttendancePunchInput): AttendanceEvent {
    // 1. Fetch active geofences for this organisation (scoped to selected centre when specified)
    let activeGeofences = this.getGeofences(organisationId).filter(g => g.isActive);
    if (input.centreId) {
      const centreGeofences = activeGeofences.filter(g => g.centreId === input.centreId);
      if (centreGeofences.length === 0) {
        throw new Error('No active geofence configured for the selected centre');
      }
      activeGeofences = centreGeofences;
    }
    if (activeGeofences.length === 0) {
      throw new Error('No active geofences configured for this organisation');
    }

    // 2. Test user against geofences (find closest match)
    let bestMatchResult: any = null;
    let matchedGeofence: Geofence | null = null;

    for (const geo of activeGeofences) {
      const result = verifyGeofenceLocation(
        {
          latitude: input.latitude,
          longitude: input.longitude,
          accuracy: input.accuracy,
          timestamp: input.clientTimestamp,
        },
        geo
      );

      if (result.isVerified) {
        bestMatchResult = result;
        matchedGeofence = geo;
        break;
      } else if (!bestMatchResult || result.calculatedDistanceMeters < bestMatchResult.calculatedDistanceMeters) {
        bestMatchResult = result;
        matchedGeofence = geo;
      }
    }

    const serverTimestamp = new Date().toISOString();
    const requiresSelfie = Boolean(matchedGeofence?.selfieRequired);
    const hasSelfie = Boolean(input.selfieBase64 && String(input.selfieBase64).trim().length > 0);
    const event: AttendanceEvent = {
      id: `att-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      organisationId,
      membershipId: input.membershipId,
      shiftAssignmentId: input.shiftAssignmentId,
      geofenceId: matchedGeofence?.id,
      eventType: input.eventType,
      clientTimestamp: input.clientTimestamp,
      serverTimestamp,
      latitude: input.latitude,
      longitude: input.longitude,
      accuracy: input.accuracy,
      calculatedDistance: bestMatchResult?.calculatedDistanceMeters ?? -1,
      status: bestMatchResult?.status ?? 'rejected_outside',
      selfieUrl: hasSelfie ? 'r2://evidence/selfie-captured.jpg' : undefined,
      riskFlags: requiresSelfie && !hasSelfie ? [...(bestMatchResult?.riskFlags || []), 'MISSING_SELFIE'] : bestMatchResult?.riskFlags,
      createdAt: serverTimestamp,
    };

    this.db.attendanceEvents.unshift(event);
    if (event.status === 'verified' || event.status === 'exception_approved') {
      recalculateDailySummary(this.db, organisationId, input.membershipId, toDateOnly(input.clientTimestamp || serverTimestamp));
    }
    return event;
  }

  public getAttendanceHistory(organisationId: string, membershipId?: string): any[] {
    let events = this.db.attendanceEvents.filter(e => e.organisationId === organisationId);
    if (membershipId) {
      events = events.filter(e => e.membershipId === membershipId);
    }

    return events.map(e => {
      const membership = this.db.memberships.find(m => m.id === e.membershipId);
      const isVirtualSuperadmin = Boolean(!membership && e.membershipId?.startsWith('mem-superadmin'));
      const person = membership
        ? this.db.persons.find(p => p.id === membership.personId)
        : isVirtualSuperadmin
        ? this.db.persons.find(p => p.id === 'person-superadmin' || p.userId === 'user-superadmin')
        : undefined;
      const geofence = this.db.geofences.find(g => g.id === e.geofenceId);

      return {
        ...e,
        employeeName: person
          ? `${person.firstName || ''} ${person.lastName || ''}`.trim()
          : isVirtualSuperadmin
          ? 'Platform Super Admin'
          : '',
        staffCode: membership?.staffCode || (isVirtualSuperadmin ? 'PLATFORM-ADMIN' : undefined),
        geofenceName: geofence?.name || 'Unknown Location',
      };
    });
  }

  public correctAttendance(
    organisationId: string,
    input: {
      attendanceEventId: string;
      newStatus: string;
      reason: string;
    },
    performedByPersonId: string
  ) {
    const event = this.db.attendanceEvents.find(
      e => e.id === input.attendanceEventId && e.organisationId === organisationId
    );
    if (!event) {
      throw new Error('Attendance event not found');
    }

    const originalStatus = event.status;
    event.status = input.newStatus as any;

    const correction = {
      id: `corr-${Date.now()}`,
      organisationId,
      attendanceEventId: event.id,
      originalStatus,
      newStatus: input.newStatus,
      reason: input.reason,
      correctedBy: performedByPersonId,
      correctedAt: new Date().toISOString(),
    };

    this.db.attendanceCorrections.push(correction);

    this.db.logAudit({
      organisationId,
      entityType: 'attendance_event',
      entityId: event.id,
      action: 'CORRECT',
      performedBy: performedByPersonId,
      oldValues: { status: originalStatus },
      newValues: { status: input.newStatus },
      reason: input.reason,
    });

    return correction;
  }

  // --- Missed Attendance Regularisation ---
  public getRegularisationPolicy(organisationId: string) {
    return getRegularisationPolicy(this.db, organisationId);
  }

  public updateRegularisationPolicy(organisationId: string, input: any, actor: AttendanceActorContext) {
    return updateRegularisationPolicy(this.db, organisationId, input, actor);
  }

  public getDaySnapshot(organisationId: string, membershipId: string, date: string) {
    return getDayAttendanceAndRosterSnapshot(this.db, organisationId, membershipId, date);
  }

  public recalculateSummary(
    organisationId: string,
    membershipId: string,
    date: string,
    regularisationRequestId?: string,
    updatePayrollOnApproval?: boolean
  ) {
    return recalculateDailySummary(this.db, organisationId, membershipId, date, regularisationRequestId, updatePayrollOnApproval);
  }

  public getDailySummaries(organisationId: string, filters?: { membershipId?: string; centreId?: string; departmentId?: string; date?: string }) {
    return this.db.attendanceDailySummaries
      .filter(s => {
        if (s.organisationId !== organisationId) return false;
        if (filters?.membershipId && s.membershipId !== filters.membershipId) return false;
        if (filters?.centreId && s.centreId !== filters.centreId) return false;
        if (filters?.departmentId && s.departmentId !== filters.departmentId) return false;
        if (filters?.date && s.date !== filters.date) return false;
        return true;
      })
      .map(s => {
        const meta = getEmployeeAttendanceMeta(this.db, organisationId, s.membershipId);
        return {
          ...s,
          employeeName: meta?.fullName || s.membershipId,
          staffCode: meta?.staffCode,
          centreName: meta?.centreName,
          departmentName: meta?.departmentName,
        };
      });
  }

  public listRegularisationRequests(
    organisationId: string,
    filters?: { membershipId?: string; status?: string; centreId?: string; departmentId?: string; date?: string }
  ) {
    return this.db.attendanceRegularisationRequests
      .filter(r => {
        if (organisationId && r.organisationId !== organisationId) return false;
        if (filters?.membershipId && r.membershipId !== filters.membershipId) return false;
        if (filters?.status && filters.status !== 'all' && r.status !== filters.status) return false;
        if (filters?.centreId && r.centreId !== filters.centreId) return false;
        if (filters?.departmentId && r.departmentId !== filters.departmentId) return false;
        if (filters?.date && r.attendanceDate !== filters.date) return false;
        return true;
      })
      .map(r => hydrateRegularisationRequest(this.db, r));
  }

  public getRegularisationRequest(organisationId: string, requestId: string) {
    const req = this.db.attendanceRegularisationRequests.find(
      r => r.id === requestId && r.organisationId === organisationId
    );
    if (!req) {
      throw new AttendanceDomainError(404, 'REQUEST_NOT_FOUND', 'Attendance regularisation request not found');
    }
    return hydrateRegularisationRequest(this.db, req);
  }

  public createRegularisationRequest(organisationId: string, input: any, actor: AttendanceActorContext) {
    const req = createRegularisationRequest(this.db, organisationId, input, actor);
    return hydrateRegularisationRequest(this.db, req);
  }

  public actOnRegularisationRequest(organisationId: string, requestId: string, input: any, actor: AttendanceActorContext) {
    const req = actOnRegularisationRequest(this.db, organisationId, requestId, input, actor);
    return hydrateRegularisationRequest(this.db, req);
  }

  // --- Overtime Management ---
  public getOvertimePolicies(organisationId: string) {
    return getOvertimePolicies(this.db, organisationId);
  }

  public saveOvertimePolicy(organisationId: string, input: any, actor: AttendanceActorContext) {
    return createOrUpdateOvertimePolicy(this.db, organisationId, input, actor);
  }

  public resolveOvertimeRule(organisationId: string, date: string, departmentId?: string, staffCategoryId?: string, staffCategory?: string) {
    return resolveEffectiveOvertimeRule(this.db, organisationId, date, departmentId, staffCategoryId, staffCategory);
  }

  public calculatePotentialOvertime(
    organisationId: string,
    membershipId: string,
    date: string,
    overrides?: { dayType?: OvertimeDayType; actualStartAt?: string; actualEndAt?: string; approvedBreakMinutes?: number }
  ) {
    return calculatePotentialOvertime(this.db, organisationId, membershipId, date, overrides);
  }

  public getMonthlyOvertimeHoursUsed(organisationId: string, membershipId: string, payrollMonth: string) {
    return getMonthlyOvertimeHoursUsed(this.db, organisationId, membershipId, payrollMonth);
  }

  public listOvertimeRequests(
    organisationId: string,
    filters?: { membershipId?: string; status?: string; payrollMonth?: string; centreId?: string; departmentId?: string; date?: string }
  ) {
    return this.db.overtimeRequests
      .filter(o => {
        if (organisationId && o.organisationId !== organisationId) return false;
        if (filters?.membershipId && o.membershipId !== filters.membershipId) return false;
        if (filters?.status && filters.status !== 'all' && o.status !== filters.status) return false;
        if (filters?.payrollMonth && o.payrollMonth !== filters.payrollMonth) return false;
        if (filters?.centreId && o.centreId !== filters.centreId) return false;
        if (filters?.departmentId && o.departmentId !== filters.departmentId) return false;
        if (filters?.date && o.date !== filters.date) return false;
        return true;
      })
      .map(o => hydrateOvertimeRequest(this.db, o));
  }

  public getOvertimeRequest(organisationId: string, requestId: string) {
    const req = this.db.overtimeRequests.find(
      o => o.id === requestId && o.organisationId === organisationId
    );
    if (!req) {
      throw new AttendanceDomainError(404, 'OVERTIME_REQUEST_NOT_FOUND', 'Overtime request not found');
    }
    return hydrateOvertimeRequest(this.db, req);
  }

  public createOvertimeRequest(organisationId: string, input: any, actor: AttendanceActorContext) {
    const req = createOvertimeRequest(this.db, organisationId, input, actor);
    return hydrateOvertimeRequest(this.db, req);
  }

  public actOnOvertimeRequest(organisationId: string, requestId: string, input: any, actor: AttendanceActorContext) {
    const req = actOnOvertimeRequest(this.db, organisationId, requestId, input, actor);
    return hydrateOvertimeRequest(this.db, req);
  }
}
