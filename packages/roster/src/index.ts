import { ShiftDefinition, DutyRosterAssignment, DutyRoster } from '@minihrms/types';
import { InMemoryMiniHrmsDb } from '@minihrms/database';

export interface ShiftSwapRequestRecord {
  id: string;
  organisationId: string;
  requesterAssignmentId: string;
  targetAssignmentId: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  requestedBy: string;
  approvedBy?: string;
  approvedAt?: string;
  reason?: string;
  createdAt: string;
  // Hydrated
  requesterName?: string;
  targetName?: string;
  requesterShift?: string;
  targetShift?: string;
}

export class RosterService {
  public swapRequests: ShiftSwapRequestRecord[] = [];

  constructor(private db: InMemoryMiniHrmsDb) {}

  public getShifts(organisationId: string): ShiftDefinition[] {
    return this.db.shifts
      .filter(s => s.organisationId === organisationId)
      .map(s => ({
        id: s.id,
        organisationId: s.organisationId,
        name: s.name,
        code: s.code,
        startTime: s.startTime,
        endTime: s.endTime,
        isOvernight: Boolean(s.isOvernight),
        breakDurationMinutes: Number(s.breakDurationMinutes ?? 30),
        graceMinutes: Number(s.graceMinutes ?? 15),
        colorHex: s.colorHex || '#4f46e5',
        isActive: Boolean(s.isActive),
        appliesToCategories: Array.isArray(s.appliesToCategories)
          ? s.appliesToCategories
          : ['DOCTOR', 'NURSE', 'ALLIED_SUPPORT', 'RECEPTIONIST'],
      }));
  }

  public createShift(
    organisationId: string,
    input: {
      name: string;
      code: string;
      startTime: string;
      endTime: string;
      isOvernight?: boolean;
      breakDurationMinutes?: number;
      graceMinutes?: number;
      colorHex?: string;
      appliesToCategories?: string[];
    }
  ): ShiftDefinition {
    const cleanName = String(input.name || '').trim();
    const cleanCode = String(input.code || '').trim().toUpperCase();
    const startTime = String(input.startTime || '').trim();
    const endTime = String(input.endTime || '').trim();

    if (!cleanName || !cleanCode || !startTime || !endTime) {
      throw new Error('Shift name, code, startTime, and endTime are required');
    }

    const dup = this.db.shifts.find(
      s => s.organisationId === organisationId && String(s.code || '').toUpperCase() === cleanCode
    );
    if (dup) {
      throw new Error(`Shift template with code "${cleanCode}" already exists in this organisation`);
    }

    const isOvernight =
      input.isOvernight !== undefined ? Boolean(input.isOvernight) : endTime <= startTime;
    const breakDurationMinutes =
      input.breakDurationMinutes !== undefined ? Number(input.breakDurationMinutes) : 30;
    const graceMinutes = input.graceMinutes !== undefined ? Number(input.graceMinutes) : 15;
    const colorHex = input.colorHex || (isOvernight ? '#1e293b' : '#4f46e5');

    const shift: ShiftDefinition = {
      id: `shift-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
      organisationId,
      name: cleanName,
      code: cleanCode,
      startTime,
      endTime,
      isOvernight,
      breakDurationMinutes,
      graceMinutes,
      colorHex,
      isActive: true,
      appliesToCategories:
        Array.isArray(input.appliesToCategories) && input.appliesToCategories.length > 0
          ? input.appliesToCategories
          : ['DOCTOR', 'NURSE', 'ALLIED_SUPPORT', 'RECEPTIONIST'],
    };

    this.db.shifts.push({
      ...shift,
      isOvernight: shift.isOvernight ? 1 : 0,
      isActive: 1,
    });

    return shift;
  }

  public getAssignments(
    organisationId: string,
    date?: string,
    filters?: { startDate?: string; endDate?: string; membershipId?: string }
  ): any[] {
    const shifts = this.getShifts(organisationId);
    let assignments = this.db.assignments.filter(a => {
      if (a.organisationId) return a.organisationId === organisationId;
      return shifts.some(s => s.id === a.shiftId);
    });

    if (date) {
      assignments = assignments.filter(a => a.date === date);
    }
    if (filters?.startDate) {
      assignments = assignments.filter(a => a.date >= filters.startDate!);
    }
    if (filters?.endDate) {
      assignments = assignments.filter(a => a.date <= filters.endDate!);
    }
    if (filters?.membershipId) {
      assignments = assignments.filter(a => a.membershipId === filters.membershipId);
    }

    return assignments.map(a => {
      const shift = shifts.find(s => s.id === a.shiftId);
      const membership = this.db.memberships.find(m => m.id === a.membershipId);
      const person = membership ? this.db.persons.find(p => p.id === membership.personId) : undefined;

      return {
        ...a,
        organisationId: a.organisationId || organisationId,
        shift,
        employeeName: `${person?.firstName || ''} ${person?.lastName || ''}`.trim() || membership?.staffCode || 'Staff Member',
        staffCode: membership?.staffCode,
        designation: membership?.designation,
      };
    });
  }

  public getRosterForDate(organisationId: string, date?: string): any[] {
    return this.getAssignments(organisationId, date);
  }

  public assignShift(
    organisationId: string,
    input: {
      membershipId: string;
      shiftId: string;
      date: string;
      notes?: string;
    },
    performedByPersonId: string = 'system',
    leaveCheckFn?: (orgId: string, memId: string, date: string) => boolean
  ) {
    if (!input.membershipId || !input.shiftId || !input.date) {
      throw new Error('membershipId, shiftId, and date are required');
    }

    const membership = this.db.memberships.find(
      m => m.id === input.membershipId && m.organisationId === organisationId
    );
    if (!membership) {
      throw new Error('Selected employee membership not found in the active organisation');
    }

    const shift = this.db.shifts.find(
      s => s.id === input.shiftId && s.organisationId === organisationId
    );
    if (!shift) {
      throw new Error('Selected shift template not found in the active organisation');
    }

    // 1. Leave conflict validation
    if (leaveCheckFn && leaveCheckFn(organisationId, input.membershipId, input.date)) {
      throw new Error(`Conflict: Employee has approved leave on ${input.date}. Cannot schedule shift.`);
    }

    // 2. Double booking validation: check if already assigned to a shift on this date
    const existing = this.db.assignments.find(
      a => a.membershipId === input.membershipId && a.date === input.date && a.status === 'scheduled'
    );
    if (existing) {
      throw new Error(`Conflict: Employee is already scheduled for shift ${existing.shiftId} on ${input.date}`);
    }

    const assignment = {
      id: `assign-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      rosterId: 'roster-default',
      organisationId,
      membershipId: input.membershipId,
      shiftId: input.shiftId,
      date: input.date,
      status: 'scheduled',
      notes: input.notes,
    };

    this.db.assignments.push(assignment);

    this.db.logAudit({
      organisationId,
      entityType: 'duty_roster_assignment',
      entityId: assignment.id,
      action: 'CREATE',
      performedBy: performedByPersonId,
      newValues: assignment,
      reason: 'Scheduled employee on clinical duty roster',
    });

    return assignment;
  }

  public publishRoster(organisationId: string, rosterId: string, performedByPersonId: string) {
    let roster = this.db.rosters.find(r => r.id === rosterId && r.organisationId === organisationId);
    if (!roster) {
      roster = {
        id: rosterId || `roster-${Date.now()}`,
        organisationId,
        name: 'Published Duty Roster',
        startDate: new Date().toISOString().split('T')[0],
        endDate: new Date().toISOString().split('T')[0],
        status: 'published',
        publishedAt: new Date().toISOString(),
        publishedBy: performedByPersonId,
        createdAt: new Date().toISOString(),
      };
      this.db.rosters.push(roster);
    } else {
      roster.status = 'published';
      roster.publishedAt = new Date().toISOString();
      roster.publishedBy = performedByPersonId;
    }

    this.db.logAudit({
      organisationId,
      entityType: 'duty_roster',
      entityId: roster.id,
      action: 'UPDATE',
      performedBy: performedByPersonId,
      newValues: { status: 'published' },
      reason: 'Published hospital duty roster schedule',
    });

    return roster;
  }

  // Shift Swaps
  public requestShiftSwap(
    organisationId: string,
    input: {
      requesterAssignmentId: string;
      targetAssignmentId: string;
      requestedByMembershipId: string;
      reason?: string;
    }
  ): ShiftSwapRequestRecord {
    const reqAssign = this.db.assignments.find(
      a => a.id === input.requesterAssignmentId && a.organisationId === organisationId
    );
    const targetAssign = this.db.assignments.find(
      a => a.id === input.targetAssignmentId && a.organisationId === organisationId
    );

    if (!reqAssign || !targetAssign) {
      throw new Error('One or both shift assignments not found in this organisation');
    }

    const swap: ShiftSwapRequestRecord = {
      id: `swap-${Date.now()}`,
      organisationId,
      requesterAssignmentId: input.requesterAssignmentId,
      targetAssignmentId: input.targetAssignmentId,
      status: 'pending',
      requestedBy: input.requestedByMembershipId,
      reason: input.reason,
      createdAt: new Date().toISOString(),
    };

    this.swapRequests.push(swap);
    return swap;
  }

  public approveShiftSwap(organisationId: string, swapId: string, approvedByPersonId: string): ShiftSwapRequestRecord {
    const swap = this.swapRequests.find(s => s.id === swapId && s.organisationId === organisationId);
    if (!swap) {
      throw new Error('Swap request not found');
    }

    if (swap.status !== 'pending') {
      throw new Error(`Swap request has already been ${swap.status}`);
    }

    const reqAssign = this.db.assignments.find(
      a => a.id === swap.requesterAssignmentId && a.organisationId === organisationId
    );
    const targetAssign = this.db.assignments.find(
      a => a.id === swap.targetAssignmentId && a.organisationId === organisationId
    );

    if (!reqAssign || !targetAssign) {
      throw new Error('Shift assignments not found for swap execution');
    }

    // Atomic swap of employees
    const tempMembershipId = reqAssign.membershipId;
    reqAssign.membershipId = targetAssign.membershipId;
    targetAssign.membershipId = tempMembershipId;

    swap.status = 'approved';
    swap.approvedBy = approvedByPersonId;
    swap.approvedAt = new Date().toISOString();

    this.db.logAudit({
      organisationId,
      entityType: 'shift_swap_request',
      entityId: swap.id,
      action: 'UPDATE',
      performedBy: approvedByPersonId,
      newValues: { status: 'approved', swappedAssignments: [reqAssign.id, targetAssign.id] },
      reason: 'Approved clinical shift swap between healthcare staff',
    });

    return swap;
  }

  public getSwapRequests(organisationId: string): ShiftSwapRequestRecord[] {
    return this.swapRequests.filter(s => s.organisationId === organisationId);
  }
}
