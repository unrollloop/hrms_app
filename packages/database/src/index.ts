export * from './schema';
export * from './seed';

import { SEED_DATA } from './seed';

/**
 * Lightweight in-memory database store for testing, offline execution, and fast unit verification.
 */
export class InMemoryMiniHrmsDb {
  public organisations = SEED_DATA.organisations.map(o => ({ ...o }));
  public centres = SEED_DATA.centres.map(c => ({ ...c }));
  public departments = SEED_DATA.departments.map(d => ({ ...d }));
  public wards = (SEED_DATA.wards || []).map(w => ({ ...w }));
  public designations = (SEED_DATA.designations || []).map(d => ({ ...d }));
  public employmentTypes = (SEED_DATA.employmentTypes || []).map(e => ({ ...e }));
  public staffCategories: any[] = (SEED_DATA.staffCategories || []).map(sc => ({ ...sc }));
  public users: any[] = [
    {
      id: SEED_DATA.superadmin.id,
      email: SEED_DATA.superadmin.email,
      passwordHash: SEED_DATA.superadmin.passwordHash,
      isPlatformSuperadmin: 1,
      mustChangePassword: 0,
      status: 'active',
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    },
    ...SEED_DATA.users.map(u => ({ ...u })),
  ];
  public persons: any[] = [
    {
      id: 'person-superadmin',
      userId: 'user-superadmin',
      firstName: 'Platform',
      lastName: 'Super Admin',
      phone: '+919999900000',
      dateOfBirth: '1980-01-01',
      gender: 'other',
      avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=128&q=80',
      createdAt: '2026-11-01T00:00:00Z',
    },
    ...SEED_DATA.persons.map(p => ({ ...p })),
  ];
  public memberships: any[] = SEED_DATA.memberships.map(m => ({ ...m }));
  public membershipRoles: any[] = SEED_DATA.membershipRoles.map(mr => ({ ...mr }));
  public geofences = [...SEED_DATA.geofences];
  public shifts = [...SEED_DATA.shifts];
  public rosters: any[] = [
    {
      id: 'roster-pn-dec',
      organisationId: 'org-prasad-netralaya',
      name: 'December 2026 Clinical Duty Roster',
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      status: 'published',
      createdAt: '2026-11-28T08:00:00Z',
    },
    {
      id: 'roster-sun-dec',
      organisationId: 'org-sunrise-hospital',
      name: 'December 2026 Cardiology & ICU Roster',
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      status: 'published',
      createdAt: '2026-11-28T08:00:00Z',
    },
  ];
  public assignments: any[] = (SEED_DATA.rosterAssignments || []).map(a => ({ ...a }));
  public attendanceEvents: any[] = [
    {
      id: 'att-seed-pn-1',
      organisationId: 'org-prasad-netralaya',
      membershipId: 'mem-deepa-prasad',
      geofenceId: 'geo-prasad-udupi',
      eventType: 'check_in',
      clientTimestamp: '2026-12-03T02:42:00Z',
      serverTimestamp: '2026-12-03T02:42:05Z',
      latitude: 13.33899,
      longitude: 74.74679,
      accuracy: 9,
      calculatedDistance: 8,
      status: 'verified',
      createdAt: '2026-12-03T02:42:05Z',
    },
    {
      id: 'att-seed-sun-1',
      organisationId: 'org-sunrise-hospital',
      membershipId: 'mem-kavitha-sunrise',
      geofenceId: 'geo-sunrise-mangalore',
      eventType: 'check_in',
      clientTimestamp: '2026-12-03T03:05:00Z',
      serverTimestamp: '2026-12-03T03:05:04Z',
      latitude: 12.91412,
      longitude: 74.85602,
      accuracy: 11,
      calculatedDistance: 10,
      status: 'verified',
      createdAt: '2026-12-03T03:05:04Z',
    },
  ];
  public attendanceCorrections: any[] = [];
  public doctorStatuses = [...SEED_DATA.doctorStatuses];
  public doctorDelegations = [...SEED_DATA.doctorDelegations];
  public medicalCamps = [...SEED_DATA.medicalCamps];
  public campSlots = [...SEED_DATA.campSlots];
  public campRegistrations = [...(SEED_DATA.campRegistrations || [])];
  public auditLogs: any[] = [
    {
      id: 'audit-seed-pn-1',
      organisationId: 'org-prasad-netralaya',
      entityType: 'geofence',
      entityId: 'geo-prasad-udupi',
      action: 'CREATE',
      performedBy: 'person-admin-prasad',
      newValues: { radiusMeters: 150, campus: 'Udupi Main Campus' },
      reason: 'Initialized Prasad Netralaya Udupi Main Campus geofence boundary',
      createdAt: '2026-11-01T08:00:00Z',
    },
    {
      id: 'audit-seed-sun-1',
      organisationId: 'org-sunrise-hospital',
      entityType: 'geofence',
      entityId: 'geo-sunrise-mangalore',
      action: 'CREATE',
      performedBy: 'person-ramesh',
      newValues: { radiusMeters: 120, campus: 'Sunrise Mangalore City Centre' },
      reason: 'Initialized Sunrise Multi-Speciality Hospital Balmatta Road geofence',
      createdAt: '2026-11-01T08:30:00Z',
    },
  ];

  public cabins: any[] = [
    {
      id: 'cab-1',
      organisationId: 'org-prasad-netralaya',
      centreId: 'centre-prasad-udupi',
      departmentId: 'dept-pn-opd',
      cabinNumber: '101',
      displayName: 'Cabin 101 — Director Suite (Cornea)',
      name: 'Cabin 101 — Director Suite (Cornea)',
      cabinType: 'Consultation',
      status: 'occupied',
      assignedDoctorMembershipId: 'mem-krishna-prasad',
      assignedDoctorId: 'Dr. Krishna Prasad',
      allowShared: false,
      notes: 'Primary corneal surgical consultation suite',
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    },
    {
      id: 'cab-2',
      organisationId: 'org-prasad-netralaya',
      centreId: 'centre-prasad-udupi',
      departmentId: 'dept-pn-opd',
      cabinNumber: '102',
      displayName: 'Cabin 102 — Vitreo-Retina Suite',
      name: 'Cabin 102 — Vitreo-Retina Suite',
      cabinType: 'Consultation',
      status: 'available',
      assignedDoctorMembershipId: null,
      assignedDoctorId: null,
      allowShared: false,
      notes: 'Retinal angiography & fundus clinic',
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    },
    {
      id: 'cab-3',
      organisationId: 'org-prasad-netralaya',
      centreId: 'centre-prasad-udupi',
      departmentId: 'dept-pn-opd',
      cabinNumber: '103',
      displayName: 'Cabin 103 — Glaucoma & Anterior Segment',
      name: 'Cabin 103 — Glaucoma & Anterior Segment',
      cabinType: 'Consultation',
      status: 'available',
      assignedDoctorMembershipId: null,
      assignedDoctorId: null,
      allowShared: false,
      notes: 'Glaucoma perimetry and pressure clinic',
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    },
    {
      id: 'cab-4',
      organisationId: 'org-prasad-netralaya',
      centreId: 'centre-prasad-udupi',
      departmentId: 'dept-pn-ot',
      cabinNumber: 'OT-1',
      displayName: 'OT Suite 1 — Femtosecond Laser OT',
      name: 'OT Suite 1 — Femtosecond Laser OT',
      cabinType: 'Operation Theatre',
      status: 'available',
      assignedDoctorMembershipId: null,
      assignedDoctorId: null,
      allowShared: true,
      notes: 'Shared surgical laser theatre',
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    },
    {
      id: 'cab-sun-1',
      organisationId: 'org-sunrise-hospital',
      centreId: 'centre-sunrise-mangalore',
      departmentId: 'dept-sun-opd',
      cabinNumber: '201',
      displayName: 'Suite 201 — Cardiology Consultation',
      name: 'Suite 201 — Cardiology Consultation',
      cabinType: 'Consultation',
      status: 'occupied',
      assignedDoctorMembershipId: 'mem-kavitha-sunrise',
      assignedDoctorId: 'Dr. Kavitha Rao',
      allowShared: false,
      notes: 'Senior Consultant Cardiologist suite',
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    },
    {
      id: 'cab-sun-2',
      organisationId: 'org-sunrise-hospital',
      centreId: 'centre-sunrise-mangalore',
      departmentId: 'dept-sun-opd',
      cabinNumber: '202',
      displayName: 'Suite 202 — Visiting Ophthalmology Clinic',
      name: 'Suite 202 — Visiting Ophthalmology Clinic',
      cabinType: 'Consultation',
      status: 'occupied',
      assignedDoctorMembershipId: 'mem-krishna-sunrise',
      assignedDoctorId: 'Dr. Krishna Prasad',
      allowShared: false,
      notes: 'Tuesday/Thursday visiting ophthalmology clinic',
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    },
    {
      id: 'cab-sun-3',
      organisationId: 'org-sunrise-hospital',
      centreId: 'centre-sunrise-mangalore',
      departmentId: 'dept-sun-er',
      cabinNumber: 'ER-1',
      displayName: 'Emergency Trauma Bay 1',
      name: 'Emergency Trauma Bay 1',
      cabinType: 'Emergency',
      status: 'available',
      assignedDoctorMembershipId: null,
      assignedDoctorId: null,
      allowShared: true,
      notes: '24x7 emergency casualty bay',
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    },
  ];

  // Dedicated Payroll Engine Tables
  public payrollProfiles = [...(SEED_DATA.payrollProfiles || [])];
  public statutoryConfigurations = [...(SEED_DATA.statutoryConfigurations || [])];
  public salaryComponents = [...(SEED_DATA.salaryComponents || [])];
  public salaryStructures = [...(SEED_DATA.salaryStructures || [])];
  public employeeSalaryAssignments = [...(SEED_DATA.employeeSalaryAssignments || [])];
  public salaryRevisions: any[] = [];
  public payrollRuns = [...(SEED_DATA.payrollRuns || [])];
  public payrollEmployeeRecords: any[] = [];

  // Custom Roles & Permissions
  public customRoles: any[] = [];
  public customRolePermissions: any[] = [];

  // Leave Management
  public leaveTypes: any[] = [];
  public leaveBalances: any[] = [
    { id: 'bal-1', membershipId: 'mem-krishna-prasad', organisationId: 'org-prasad-netralaya', leaveType: 'sick', totalQuota: 12, usedDays: 1, remainingDays: 11 },
    { id: 'bal-2', membershipId: 'mem-deepa-prasad', organisationId: 'org-prasad-netralaya', leaveType: 'casual', totalQuota: 12, usedDays: 2, remainingDays: 10 },
  ];
  public leaveRequests: any[] = [];
  public notifications: any[] = [];

  // Internal Chat & Messaging Collections
  public messagingPolicies: any[] = (SEED_DATA.messagingPolicies || []).map(p => ({ ...p }));
  public messagingEntitlements: any[] = (SEED_DATA.messagingEntitlements || []).map(e => ({ ...e }));
  public messagingAccessGrants: any[] = [...(SEED_DATA.messagingAccessGrants || [])];
  public conversations: any[] = (SEED_DATA.conversations || []).map(c => ({ ...c }));
  public conversationMembers: any[] = (SEED_DATA.conversationMembers || []).map(cm => ({ ...cm }));
  public messages: any[] = (SEED_DATA.messages || []).map(m => ({ ...m }));
  public messageReceipts: any[] = (SEED_DATA.messageReceipts || []).map(r => ({ ...r }));
  public messageReactions: any[] = (SEED_DATA.messageReactions || []).map(r => ({ ...r }));
  public messageAttachments: any[] = [...(SEED_DATA.messageAttachments || [])];
  public groupMembershipHistory: any[] = (SEED_DATA.groupMembershipHistory || []).map(h => ({ ...h }));
  public messagingNotifications: any[] = [...(SEED_DATA.messagingNotifications || [])];
  public messagingAuditEvents: any[] = (SEED_DATA.messagingAuditEvents || []).map(a => ({ ...a }));
  public userMessagingPreferences: any[] = [...(SEED_DATA.userMessagingPreferences || [])];
  public messagingPushTokens: any[] = [];
  public messagingPresence: Record<string, { status: 'online' | 'away' | 'offline'; lastSeenAt: string }> = {};
  public sessionsRevokedBefore: Record<string, number> = {};
  public messagingAbuseReports: any[] = [];

  // Missed Attendance Regularisation & Overtime Management
  public attendanceRegularisationPolicies: any[] = (SEED_DATA.attendanceRegularisationPolicies || []).map(p => ({
    ...p,
    approvalStages: [...(p.approvalStages || [])],
  }));
  public overtimePolicies: any[] = (SEED_DATA.overtimePolicies || []).map(p => ({
    ...p,
    departmentOverrides: (p.departmentOverrides || []).map((d: any) => ({ ...d })),
    categoryOverrides: (p.categoryOverrides || []).map((c: any) => ({ ...c })),
    approvalStages: [...(p.approvalStages || [])],
  }));
  public attendanceDailySummaries: any[] = (SEED_DATA.attendanceDailySummaries || []).map(s => ({ ...s }));
  public attendanceRegularisationRequests: any[] = (SEED_DATA.attendanceRegularisationRequests || []).map(r => ({
    ...r,
    approvalSteps: (r.approvalSteps || []).map((s: any) => ({ ...s })),
    history: (r.history || []).map((h: any) => ({ ...h })),
    correctionEventIds: [...(r.correctionEventIds || [])],
  }));
  public overtimeRequests: any[] = (SEED_DATA.overtimeRequests || []).map(o => ({
    ...o,
    approvalSteps: (o.approvalSteps || []).map((s: any) => ({ ...s })),
    history: (o.history || []).map((h: any) => ({ ...h })),
  }));
  public supplementaryPayrollAdjustments: any[] = [...(SEED_DATA.supplementaryPayrollAdjustments || [])];

  // SaaS Super Admin Control Plane Collections
  public userInvitations: any[] = (SEED_DATA.userInvitations || []).map(i => ({ ...i }));
  public userDevices: any[] = (SEED_DATA.userDevices || []).map(d => ({ ...d }));
  public loginHistory: any[] = (SEED_DATA.loginHistory || []).map(l => ({ ...l }));
  public userPermissionGrants: any[] = [];
  public verifiedContactChanges: any[] = [];
  public membershipHistory: any[] = [];
  public rolePermissionHistory: any[] = [];
  public platformEvents: any[] = (SEED_DATA.platformEvents || []).map(ev => ({
    ...ev,
    organisationIds: [...(ev.organisationIds || [])],
    audienceRefs: [...(ev.audienceRefs || [])],
  }));
  public eventParticipants: any[] = (SEED_DATA.eventParticipants || []).map(ep => ({ ...ep }));
  public organisationModules: any[] = [];
  public securityEvents: any[] = (SEED_DATA.securityEvents || []).map(se => ({ ...se }));
  public platformAnnouncements: any[] = (SEED_DATA.platformAnnouncements || []).map(pa => ({
    ...pa,
    targetOrganisationIds: [...(pa.targetOrganisationIds || [])],
  }));
  public platformSettings: any = JSON.parse(JSON.stringify(SEED_DATA.platformSettings || {}));
  public platformSettingsHistory: any[] = [];
  public clientSecurityPolicy: {
    minAndroidVersion: string | null;
    minIosVersion: string | null;
    minWebVersion: string | null;
    blockUnknownMobileVersions: boolean;
    updatedBy?: string;
    updatedAt?: string;
  } = {
    minAndroidVersion: null,
    minIosVersion: null,
    minWebVersion: null,
    blockUnknownMobileVersions: false,
  };
  public blockedClients: Array<{
    id: string;
    targetType: 'device_fingerprint' | 'installation_id' | 'ip_address' | 'app_version';
    targetValue: string;
    platform: 'all' | 'android' | 'ios' | 'web';
    reason: string;
    blockedBy: string;
    blockedAt: string;
    expiresAt?: string | null;
    isActive: boolean;
  }> = [];
  public drishtiConfig: {
    provider: 'cloudflare_workers_ai' | 'google_gemini' | 'deterministic_only';
    model: string;
    customSystemPrompt: string;
    temperature: number;
    maxTokens: number;
    contextScopes: {
      leaveBalances: boolean;
      rosters: boolean;
      attendance: boolean;
      doctorCabins: boolean;
      holidaysAndCamps: boolean;
      payslipSummary: boolean;
      hrApprovals: boolean;
      moduleGuides: boolean;
    };
    updatedBy?: string;
    updatedAt?: string;
  } = {
    provider: 'cloudflare_workers_ai',
    model: '@cf/meta/llama-3.1-8b-instruct',
    customSystemPrompt:
      'You are Drishti, the helpful AI assistant for Prasad Netralaya Super Speciality Eye Hospital.',
    temperature: 0.2,
    maxTokens: 500,
    contextScopes: {
      leaveBalances: true,
      rosters: true,
      attendance: true,
      doctorCabins: true,
      holidaysAndCamps: true,
      payslipSummary: true,
      hrApprovals: true,
      moduleGuides: true,
    },
  };

  // Mobile Device & SIM Binding Collections
  public organisationAttendanceChannelPolicies: any[] = (SEED_DATA.organisationAttendanceChannelPolicies || []).map(
    (p: any) => ({ ...p, securityRecipientRoles: [...(p.securityRecipientRoles || [])] })
  );
  public membershipAttendancePolicies: any[] = (SEED_DATA.membershipAttendancePolicies || []).map((p: any) => ({ ...p }));
  public attendanceDeviceRegistrations: any[] = (SEED_DATA.attendanceDeviceRegistrations || []).map((d: any) => ({ ...d }));
  public deviceKeyVersions: any[] = (SEED_DATA.deviceKeyVersions || []).map((k: any) => ({ ...k }));
  public deviceAttestationResults: any[] = (SEED_DATA.deviceAttestationResults || []).map((a: any) => ({ ...a }));
  public simIntegrityEvents: any[] = (SEED_DATA.simIntegrityEvents || []).map((e: any) => ({ ...e }));
  public deviceReregistrationRequests: any[] = (SEED_DATA.deviceReregistrationRequests || []).map((r: any) => ({ ...r }));
  public attendanceSecurityNotifications: any[] = (SEED_DATA.attendanceSecurityNotifications || []).map((n: any) => ({ ...n }));
  public emailAlertDeliveryLogs: any[] = [];
  // Plug-in Biometrics & EasyTimePro Collections
  public biometricConnectors: any[] = [];
  public biometricTerminals: any[] = [];
  public biometricUserMappings: any[] = [];
  public biometricInboundLogs: any[] = [];
  // Organisation-level overrides & custom additions on top of Indian holidays (2026-2028)
  public holidayOverrides: any[] = [];
  public otpChallenges: Map<string, any> = new Map();
  public usedAttendanceNonces: Map<string, number> = new Map();
  public usedAttendanceIdempotencyKeys: Map<string, { result: any; expiresAt: number }> = new Map();
  private currentAuditClientMeta: {
    clientFingerprint?: string;
    deviceInstallId?: string;
    clientPlatform?: string;
    clientVersion?: string;
    ipAddress?: string;
  } | null = null;

  public setAuditClientContext(
    ctx: {
      clientFingerprint?: string;
      deviceInstallId?: string;
      clientPlatform?: string;
      clientVersion?: string;
      ipAddress?: string;
    } | null
  ) {
    this.currentAuditClientMeta = ctx;
  }

  public logAudit(entry: {
    organisationId: string;
    entityType: string;
    entityId: string;
    action: 'CREATE' | 'UPDATE' | 'DELETE' | 'CORRECT' | 'OVERRIDE' | string;
    performedBy: string;
    actorId?: string;
    actorRole?: string;
    oldValues?: any;
    newValues?: any;
    reason?: string;
    requestId?: string;
    source?: string;
    clientFingerprint?: string;
    deviceInstallId?: string;
    clientPlatform?: string;
    clientVersion?: string;
    ipAddress?: string;
  }) {
    const meta = this.currentAuditClientMeta || {};
    const clientFingerprint = entry.clientFingerprint || meta.clientFingerprint || undefined;
    const deviceInstallId = entry.deviceInstallId || meta.deviceInstallId || undefined;
    const clientId = clientFingerprint || deviceInstallId || undefined;
    const record = Object.freeze({
      id: `audit-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      organisationId: entry.organisationId,
      organisationScope: entry.organisationId,
      entityType: entry.entityType,
      resourceType: entry.entityType,
      entityId: entry.entityId,
      resourceId: entry.entityId,
      action: entry.action,
      oldValues: entry.oldValues ? JSON.stringify(entry.oldValues) : undefined,
      newValues: entry.newValues ? JSON.stringify(entry.newValues) : undefined,
      reason: entry.reason,
      performedBy: entry.performedBy,
      actorId: entry.actorId || entry.performedBy,
      actorRole: entry.actorRole || 'Authenticated Actor',
      requestId: entry.requestId || `req-${Date.now().toString(36)}`,
      ...(clientId ? { clientId } : {}),
      ...(clientFingerprint ? { clientFingerprint } : {}),
      ...(deviceInstallId ? { deviceInstallId } : {}),
      ...(entry.clientPlatform || meta.clientPlatform ? { clientPlatform: entry.clientPlatform || meta.clientPlatform } : {}),
      ...(entry.clientVersion || meta.clientVersion ? { clientVersion: entry.clientVersion || meta.clientVersion } : {}),
      ...(entry.ipAddress || meta.ipAddress ? { ipAddress: entry.ipAddress || meta.ipAddress } : {}),
      source: entry.source || 'api_gateway',
      timestamp: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    });
    this.auditLogs.unshift(record);
    return record;
  }
}

export const inMemoryDb = new InMemoryMiniHrmsDb();
export * from './indianHolidays';
