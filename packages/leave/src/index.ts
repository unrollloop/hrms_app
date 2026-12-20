import { InMemoryMiniHrmsDb } from '@minihrms/database';

export type LeaveTypeCode = 'sick_leave' | 'casual_leave' | 'earned_leave' | 'unpaid_lop' | 'comp_off' | (string & {});

export interface LeaveType {
  id: string;
  organisationId: string;
  name: string;
  code: LeaveTypeCode;
  isPaid: boolean;
  annualQuota: number;
  isActive?: boolean;
}

export interface LeaveBalance {
  membershipId: string;
  leaveTypeCode: LeaveTypeCode;
  name?: string;
  isPaid?: boolean;
  totalQuota: number;
  usedDays: number;
  availableDays: number;
  isCustomQuota?: boolean;
}

export interface LeaveRequest {
  id: string;
  organisationId: string;
  membershipId: string;
  leaveTypeCode: LeaveTypeCode;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  totalDays: number;
  reason: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  approvedBy?: string;
  approvedAt?: string;
  rejectionReason?: string;
  createdAt: string;
  // Hydrated
  employeeName?: string;
  staffCode?: string;
}

export class LeaveService {
  private static readonly DEFAULT_LEAVE_TYPES: LeaveType[] = [
    { id: 'lt-1', organisationId: 'org-prasad-netralaya', name: 'Sick Leave', code: 'sick_leave', isPaid: true, annualQuota: 12, isActive: true },
    { id: 'lt-2', organisationId: 'org-prasad-netralaya', name: 'Casual Leave', code: 'casual_leave', isPaid: true, annualQuota: 12, isActive: true },
    { id: 'lt-3', organisationId: 'org-prasad-netralaya', name: 'Earned Leave', code: 'earned_leave', isPaid: true, annualQuota: 15, isActive: true },
    { id: 'lt-4', organisationId: 'org-prasad-netralaya', name: 'Loss of Pay (Unpaid)', code: 'unpaid_lop', isPaid: false, annualQuota: 99, isActive: true },
    { id: 'lt-5', organisationId: 'org-prasad-netralaya', name: 'Compensatory Off', code: 'comp_off', isPaid: true, annualQuota: 10, isActive: true },
    { id: 'lt-6', organisationId: 'org-sunrise-hospital', name: 'Casual Leave', code: 'casual_leave', isPaid: true, annualQuota: 12, isActive: true },
    { id: 'lt-7', organisationId: 'org-sunrise-hospital', name: 'Sick Leave', code: 'sick_leave', isPaid: true, annualQuota: 12, isActive: true },
    { id: 'lt-8', organisationId: 'org-sunrise-hospital', name: 'Loss of Pay', code: 'unpaid_lop', isPaid: false, annualQuota: 99, isActive: true },
  ];

  private static readonly DEFAULT_LEAVE_REQUESTS: LeaveRequest[] = [
    {
      id: 'leave-101',
      organisationId: 'org-prasad-netralaya',
      membershipId: 'mem-deepa-prasad',
      leaveTypeCode: 'casual_leave',
      startDate: '2026-11-20',
      endDate: '2026-11-21',
      totalDays: 2,
      reason: 'Family religious function in Kundapura',
      status: 'approved',
      approvedBy: 'person-admin-prasad',
      approvedAt: '2026-11-15T10:00:00Z',
      createdAt: '2026-11-14T09:30:00Z',
    },
    {
      id: 'leave-201',
      organisationId: 'org-sunrise-hospital',
      membershipId: 'mem-ramesh-sunrise',
      leaveTypeCode: 'casual_leave',
      startDate: '2026-12-08',
      endDate: '2026-12-09',
      totalDays: 2,
      reason: 'Personal outstation travel (Mangalore accounts handover arranged)',
      status: 'pending',
      createdAt: '2026-11-18T10:15:00Z',
    },
  ];

  constructor(private db: InMemoryMiniHrmsDb) {
    if (this.db.leaveRequests.length === 0) {
      this.db.leaveRequests.push(
        ...LeaveService.DEFAULT_LEAVE_REQUESTS.map(r => ({ ...r }))
      );
    }
  }

  private get leaveRequests(): LeaveRequest[] {
    return this.db.leaveRequests;
  }

  private ensureOrgLeaveTypes(organisationId: string): LeaveType[] {
    if (!Array.isArray((this.db as any).leaveTypes)) {
      (this.db as any).leaveTypes = [];
    }
    const dbTypes = (this.db as any).leaveTypes as LeaveType[];
    const existing = dbTypes.filter(lt => lt.organisationId === organisationId);
    if (existing.length === 0) {
      const seed = LeaveService.DEFAULT_LEAVE_TYPES.filter(lt => lt.organisationId === organisationId);
      if (seed.length > 0) {
        dbTypes.push(...seed.map(lt => ({ ...lt })));
      } else {
        dbTypes.push(
          { id: `lt-${organisationId}-sick`, organisationId, name: 'Sick Leave', code: 'sick_leave', isPaid: true, annualQuota: 12, isActive: true },
          { id: `lt-${organisationId}-casual`, organisationId, name: 'Casual Leave', code: 'casual_leave', isPaid: true, annualQuota: 12, isActive: true },
          { id: `lt-${organisationId}-earned`, organisationId, name: 'Earned Leave', code: 'earned_leave', isPaid: true, annualQuota: 15, isActive: true },
          { id: `lt-${organisationId}-lop`, organisationId, name: 'Loss of Pay (Unpaid)', code: 'unpaid_lop', isPaid: false, annualQuota: 99, isActive: true },
          { id: `lt-${organisationId}-compoff`, organisationId, name: 'Compensatory Off', code: 'comp_off', isPaid: true, annualQuota: 10, isActive: true }
        );
      }
    }
    return dbTypes.filter(lt => lt.organisationId === organisationId && lt.isActive !== false);
  }

  public getLeaveTypes(organisationId: string): LeaveType[] {
    return this.ensureOrgLeaveTypes(organisationId);
  }

  public upsertLeaveType(
    organisationId: string,
    payload: { code: string; name: string; annualQuota: number; isPaid?: boolean }
  ): LeaveType {
    this.ensureOrgLeaveTypes(organisationId);
    const dbTypes = (this.db as any).leaveTypes as LeaveType[];
    const cleanCode = String(payload.code || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '');
    const cleanName = String(payload.name || '').trim();
    const quota = Number(payload.annualQuota);
    if (!cleanCode || !cleanName || !Number.isFinite(quota) || quota < 0) {
      throw new Error('Valid leave type name, code, and non-negative annualQuota are required');
    }
    const existing = dbTypes.find(
      lt => lt.organisationId === organisationId && String(lt.code).toLowerCase() === cleanCode
    );
    if (existing) {
      existing.name = cleanName;
      existing.annualQuota = quota;
      if (payload.isPaid !== undefined) existing.isPaid = Boolean(payload.isPaid);
      existing.isActive = true;
      return existing;
    }
    const created: LeaveType = {
      id: `lt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      organisationId,
      name: cleanName,
      code: cleanCode,
      isPaid: payload.isPaid !== false,
      annualQuota: quota,
      isActive: true,
    };
    dbTypes.push(created);
    return created;
  }

  public deleteLeaveType(organisationId: string, code: string): LeaveType {
    this.ensureOrgLeaveTypes(organisationId);
    const dbTypes = (this.db as any).leaveTypes as LeaveType[];
    const cleanCode = String(code || '').trim().toLowerCase();
    const existing = dbTypes.find(
      lt => lt.organisationId === organisationId && String(lt.code).toLowerCase() === cleanCode
    );
    if (!existing) {
      throw new Error('Leave type not found');
    }
    existing.isActive = false;
    return existing;
  }

  public getLeaveBalances(organisationId: string, membershipId: string): LeaveBalance[] {
    const types = this.getLeaveTypes(organisationId);
    const approvedRequests = this.leaveRequests.filter(
      r => r.organisationId === organisationId && r.membershipId === membershipId && r.status === 'approved'
    );

    return types.map(lt => {
      const approvedUsed = approvedRequests
        .filter(r => r.leaveTypeCode === lt.code)
        .reduce((sum, r) => sum + Number(r.totalDays || 0), 0);

      const override = this.db.leaveBalances.find(
        (b: any) =>
          b.organisationId === organisationId &&
          b.membershipId === membershipId &&
          (b.leaveTypeCode === lt.code || b.code === lt.code)
      );

      const totalQuota = override && Number.isFinite(Number(override.totalQuota))
        ? Number(override.totalQuota)
        : lt.annualQuota;
      const usedDays = override && typeof override.manualUsedOverride === 'number'
        ? Math.max(0, override.manualUsedOverride)
        : approvedUsed;
      const availableDays = Math.max(0, totalQuota - usedDays);

      return {
        membershipId,
        leaveTypeCode: lt.code,
        name: lt.name,
        isPaid: lt.isPaid,
        totalQuota,
        usedDays,
        availableDays,
        isCustomQuota: Boolean(override),
      };
    });
  }

  public setEmployeeLeaveBalance(
    organisationId: string,
    membershipId: string,
    leaveTypeCode: string,
    payload: { totalQuota?: number; usedDays?: number }
  ): LeaveBalance {
    const types = this.getLeaveTypes(organisationId);
    const lt = types.find(t => String(t.code).toLowerCase() === String(leaveTypeCode).toLowerCase());
    if (!lt) {
      throw new Error(`Leave type "${leaveTypeCode}" not found`);
    }
    const existing = this.db.leaveBalances.find(
      (b: any) =>
        b.organisationId === organisationId &&
        b.membershipId === membershipId &&
        (b.leaveTypeCode === lt.code || b.code === lt.code)
    );
    const current = this.getLeaveBalances(organisationId, membershipId).find(b => b.leaveTypeCode === lt.code);
    const nextQuota = payload.totalQuota !== undefined ? Number(payload.totalQuota) : (current?.totalQuota ?? lt.annualQuota);
    const nextUsed = payload.usedDays !== undefined ? Number(payload.usedDays) : (current?.usedDays ?? 0);
    if (!Number.isFinite(nextQuota) || nextQuota < 0 || !Number.isFinite(nextUsed) || nextUsed < 0) {
      throw new Error('Quota and used days must be valid non-negative numbers');
    }
    const nextAvail = Math.max(0, nextQuota - nextUsed);
    if (existing) {
      existing.leaveTypeCode = lt.code;
      existing.totalQuota = nextQuota;
      existing.usedDays = nextUsed;
      existing.manualUsedOverride = payload.usedDays !== undefined ? nextUsed : existing.manualUsedOverride;
      existing.availableDays = nextAvail;
      existing.remainingDays = nextAvail;
      existing.updatedAt = new Date().toISOString();
    } else {
      this.db.leaveBalances.push({
        id: `bal-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        organisationId,
        membershipId,
        leaveTypeCode: lt.code,
        totalQuota: nextQuota,
        usedDays: nextUsed,
        ...(payload.usedDays !== undefined ? { manualUsedOverride: nextUsed } : {}),
        availableDays: nextAvail,
        remainingDays: nextAvail,
        updatedAt: new Date().toISOString(),
      });
    }
    return {
      membershipId,
      leaveTypeCode: lt.code,
      name: lt.name,
      isPaid: lt.isPaid,
      totalQuota: nextQuota,
      usedDays: nextUsed,
      availableDays: nextAvail,
      isCustomQuota: true,
    };
  }

  public bulkAdjustLeaveBalances(
    organisationId: string,
    membershipIds: string[],
    leaveTypeCode: string,
    adjustment: { mode: 'set' | 'add' | 'deduct'; value: number }
  ): LeaveBalance[] {
    const val = Number(adjustment.value);
    if (!Number.isFinite(val) || val < 0) {
      throw new Error('Adjustment value must be a valid non-negative number');
    }
    const results: LeaveBalance[] = [];
    for (const memId of membershipIds) {
      const current = this.getLeaveBalances(organisationId, memId).find(b => b.leaveTypeCode === leaveTypeCode);
      if (!current) continue;
      const nextQuota =
        adjustment.mode === 'set'
          ? val
          : adjustment.mode === 'add'
          ? current.totalQuota + val
          : Math.max(0, current.totalQuota - val);
      results.push(this.setEmployeeLeaveBalance(organisationId, memId, leaveTypeCode, { totalQuota: nextQuota }));
    }
    return results;
  }

  public getLeaveRequests(organisationId: string, membershipId?: string): LeaveRequest[] {
    let requests = this.leaveRequests.filter(r => r.organisationId === organisationId);
    if (membershipId) {
      requests = requests.filter(r => r.membershipId === membershipId);
    }

    return requests.map(r => {
      const membership = this.db.memberships.find(m => m.id === r.membershipId);
      const person = membership ? this.db.persons.find(p => p.id === membership.personId) : undefined;

      return {
        ...r,
        employeeName: `${person?.firstName || ''} ${person?.lastName || ''}`.trim(),
        staffCode: membership?.staffCode,
      };
    });
  }

  public applyLeave(
    organisationId: string,
    input: {
      membershipId: string;
      leaveTypeCode: LeaveTypeCode;
      startDate: string;
      endDate: string;
      totalDays: number;
      reason: string;
    }
  ): LeaveRequest {
    const request: LeaveRequest = {
      id: `leave-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      organisationId,
      membershipId: input.membershipId,
      leaveTypeCode: input.leaveTypeCode,
      startDate: input.startDate,
      endDate: input.endDate,
      totalDays: Math.max(0.5, Number.isFinite(Number(input.totalDays)) ? Number(input.totalDays) : 1),
      reason: String(input.reason || '').trim(),
      status: 'pending',
      createdAt: new Date().toISOString(),
    };

    this.leaveRequests.unshift(request);
    return request;
  }

  public approveLeave(organisationId: string, leaveId: string, approvedByPersonId: string): LeaveRequest {
    const request = this.leaveRequests.find(r => r.id === leaveId && r.organisationId === organisationId);
    if (!request) {
      throw new Error('Leave request not found');
    }
    if (request.status !== 'pending') {
      throw new Error(`Leave request is already ${request.status}`);
    }
    const approverMembership = this.db.memberships.find(
      m => m.organisationId === organisationId && m.personId === approvedByPersonId && m.status === 'active'
    );
    if (approverMembership && approverMembership.id === request.membershipId) {
      throw new Error('Self-approval of your own leave request is prohibited');
    }

    request.status = 'approved';
    request.approvedBy = approvedByPersonId;
    request.approvedAt = new Date().toISOString();

    this.db.logAudit({
      organisationId,
      entityType: 'leave_request',
      entityId: request.id,
      action: 'UPDATE',
      performedBy: approvedByPersonId,
      newValues: { status: 'approved' },
      reason: 'Approved employee leave request',
    });

    return request;
  }

  public rejectLeave(organisationId: string, leaveId: string, rejectedByPersonId: string, reason: string): LeaveRequest {
    const request = this.leaveRequests.find(r => r.id === leaveId && r.organisationId === organisationId);
    if (!request) {
      throw new Error('Leave request not found');
    }
    if (request.status !== 'pending') {
      throw new Error(`Leave request is already ${request.status}`);
    }

    request.status = 'rejected';
    request.approvedBy = rejectedByPersonId;
    request.rejectionReason = reason;

    this.db.logAudit({
      organisationId,
      entityType: 'leave_request',
      entityId: request.id,
      action: 'UPDATE',
      performedBy: rejectedByPersonId,
      newValues: { status: 'rejected', rejectionReason: reason },
      reason: `Rejected leave request: ${reason}`,
    });

    return request;
  }

  public cancelLeave(organisationId: string, leaveId: string, cancelledByPersonId: string): LeaveRequest {
    const request = this.leaveRequests.find(r => r.id === leaveId && r.organisationId === organisationId);
    if (!request) {
      throw new Error('Leave request not found');
    }
    if (request.status !== 'pending') {
      throw new Error(`Cannot cancel leave request in "${request.status}" status`);
    }
    request.status = 'cancelled' as any;
    request.updatedAt = new Date().toISOString();
    this.db.logAudit({
      organisationId,
      entityType: 'leave_request',
      entityId: request.id,
      action: 'UPDATE',
      performedBy: cancelledByPersonId,
      newValues: { status: 'cancelled' },
      reason: 'Cancelled leave request',
    });
    return request;
  }

  /**
   * Checks if an employee has an approved leave overlapping with a date.
   */
  public hasLeaveOnDate(organisationId: string, membershipId: string, date: string): boolean {
    return this.leaveRequests.some(
      r =>
        r.organisationId === organisationId &&
        r.membershipId === membershipId &&
        r.status === 'approved' &&
        r.startDate <= date &&
        r.endDate >= date
    );
  }

  /**
   * Returns count of unpaid Loss of Pay (LOP) days for an employee in a given month (YYYY-MM).
   */
  public getUnpaidLopDaysInMonth(organisationId: string, membershipId: string, yearMonth: string): number {
    const monthRequests = this.leaveRequests.filter(
      r =>
        r.organisationId === organisationId &&
        r.membershipId === membershipId &&
        r.status === 'approved' &&
        r.leaveTypeCode === 'unpaid_lop' &&
        r.startDate.startsWith(yearMonth)
    );

    return monthRequests.reduce((sum, r) => sum + r.totalDays, 0);
  }
}
