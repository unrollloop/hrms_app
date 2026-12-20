import { OrgContext, Role } from '@minihrms/types';

export const SYSTEM_PERMISSIONS = {
  // Tenancy & Centres
  ORG_MANAGE: 'org:manage',
  CENTRE_MANAGE: 'centre:manage',
  DEPARTMENT_MANAGE: 'department:manage',
  SETTINGS_MANAGE: 'settings:manage',

  // Staff
  STAFF_READ_ALL: 'staff:read_all',
  STAFF_WRITE: 'staff:write',
  STAFF_READ_SELF: 'staff:read_self',

  // Duty Roster
  ROSTER_MANAGE: 'roster:manage',
  ROSTER_PUBLISH: 'roster:publish',
  ROSTER_VIEW_ALL: 'roster:view_all',
  ROSTER_VIEW_SELF: 'roster:view_self',
  ROSTER_SWAP_REQUEST: 'roster:swap_request',

  // Geofencing & Attendance
  GEOFENCE_MANAGE: 'geofence:manage',
  ATTENDANCE_CHECK_IN: 'attendance:check_in',
  ATTENDANCE_VIEW_ALL: 'attendance:view_all',
  ATTENDANCE_CORRECT: 'attendance:correct',
  ATTENDANCE_EXCEPTION: 'attendance:exception',

  // Doctor Availability
  DOCTOR_STATUS_SELF: 'doctor_status:self',
  DOCTOR_STATUS_DELEGATE: 'doctor_status:delegate',
  DOCTOR_STATUS_VIEW_BOARD: 'doctor_status:view_board',
  DOCTOR_STATUS_MANAGE_DELEGATION: 'doctor_status:manage_delegation',

  // Payroll Engine
  PAYROLL_CONFIGURE: 'payroll:configure',
  PAYROLL_PROCESS: 'payroll:process',
  PAYROLL_APPROVE: 'payroll:approve',
  PAYROLL_RELEASE: 'payroll:release',
  PAYROLL_VIEW_ALL: 'payroll:view_all',
  PAYROLL_VIEW_SELF: 'payroll:view_self',

  // Medical Camps
  CAMPS_MANAGE: 'camps:manage',
  CAMPS_ASSIGN: 'camps:assign',
  CAMPS_REGISTER_PATIENT: 'camps:register_patient',

  // Leave Management
  LEAVE_REQUEST: 'leave:request',
  LEAVE_APPROVE: 'leave:approve',
  LEAVE_VIEW_ALL: 'leave:view_all',

  // Audit & Reports
  AUDIT_VIEW: 'audit:view',
  REPORTS_GENERATE: 'reports:generate',

  // Internal Chat & Messaging
  MESSAGING_USE: 'messaging:use',
  MESSAGING_MANAGE: 'messaging:manage',
  MESSAGING_CROSS_ORG: 'messaging:cross_org',
  MESSAGING_GROUP_MANAGE: 'messaging:group_manage',
} as const;

export type PermissionCode = (typeof SYSTEM_PERMISSIONS)[keyof typeof SYSTEM_PERMISSIONS];

export const PERMISSION_MODULES = [
  {
    module: 'Staff Directory',
    permissions: [
      { code: SYSTEM_PERMISSIONS.STAFF_READ_ALL, action: 'View All' },
      { code: SYSTEM_PERMISSIONS.STAFF_WRITE, action: 'Create & Edit' },
      { code: SYSTEM_PERMISSIONS.STAFF_READ_SELF, action: 'View Self' },
    ],
  },
  {
    module: 'Duty Rosters',
    permissions: [
      { code: SYSTEM_PERMISSIONS.ROSTER_VIEW_ALL, action: 'View All' },
      { code: SYSTEM_PERMISSIONS.ROSTER_MANAGE, action: 'Create & Edit' },
      { code: SYSTEM_PERMISSIONS.ROSTER_PUBLISH, action: 'Publish' },
      { code: SYSTEM_PERMISSIONS.ROSTER_SWAP_REQUEST, action: 'Swap Requests' },
    ],
  },
  {
    module: 'Attendance & Geofencing',
    permissions: [
      { code: SYSTEM_PERMISSIONS.ATTENDANCE_CHECK_IN, action: 'Punch In/Out' },
      { code: SYSTEM_PERMISSIONS.ATTENDANCE_VIEW_ALL, action: 'View All' },
      { code: SYSTEM_PERMISSIONS.ATTENDANCE_CORRECT, action: 'Correct & Regularize' },
      { code: SYSTEM_PERMISSIONS.GEOFENCE_MANAGE, action: 'Configure Geofences' },
    ],
  },
  {
    module: 'Indian Statutory Payroll',
    permissions: [
      { code: SYSTEM_PERMISSIONS.PAYROLL_VIEW_SELF, action: 'View Own Slip' },
      { code: SYSTEM_PERMISSIONS.PAYROLL_VIEW_ALL, action: 'View Hospital Payroll' },
      { code: SYSTEM_PERMISSIONS.PAYROLL_PROCESS, action: 'Calculate & Process' },
      { code: SYSTEM_PERMISSIONS.PAYROLL_APPROVE, action: 'Approve' },
      { code: SYSTEM_PERMISSIONS.PAYROLL_RELEASE, action: 'Release & Disburse' },
      { code: SYSTEM_PERMISSIONS.PAYROLL_CONFIGURE, action: 'Configure Structures' },
    ],
  },
  {
    module: 'Doctor Availability',
    permissions: [
      { code: SYSTEM_PERMISSIONS.DOCTOR_STATUS_VIEW_BOARD, action: 'View Status Board' },
      { code: SYSTEM_PERMISSIONS.DOCTOR_STATUS_SELF, action: 'Update Own Status' },
      { code: SYSTEM_PERMISSIONS.DOCTOR_STATUS_DELEGATE, action: 'Delegated Status Update' },
      { code: SYSTEM_PERMISSIONS.DOCTOR_STATUS_MANAGE_DELEGATION, action: 'Manage Assistant Delegation' },
    ],
  },
  {
    module: 'Medical Outreach Camps',
    permissions: [
      { code: SYSTEM_PERMISSIONS.CAMPS_MANAGE, action: 'Create & Manage Camps' },
      { code: SYSTEM_PERMISSIONS.CAMPS_ASSIGN, action: 'Assign Doctors & Staff' },
      { code: SYSTEM_PERMISSIONS.CAMPS_REGISTER_PATIENT, action: 'Register Camp Patients' },
    ],
  },
  {
    module: 'Leave & Comp-Off',
    permissions: [
      { code: SYSTEM_PERMISSIONS.LEAVE_REQUEST, action: 'Apply Leave' },
      { code: SYSTEM_PERMISSIONS.LEAVE_APPROVE, action: 'Approve Leave' },
      { code: SYSTEM_PERMISSIONS.LEAVE_VIEW_ALL, action: 'View All Leaves' },
    ],
  },
  {
    module: 'Organisation Administration',
    permissions: [
      { code: SYSTEM_PERMISSIONS.ORG_MANAGE, action: 'Manage Organisation' },
      { code: SYSTEM_PERMISSIONS.CENTRE_MANAGE, action: 'Manage Centres' },
      { code: SYSTEM_PERMISSIONS.DEPARTMENT_MANAGE, action: 'Manage Departments' },
      { code: SYSTEM_PERMISSIONS.SETTINGS_MANAGE, action: 'Manage Roles & Users' },
      { code: SYSTEM_PERMISSIONS.AUDIT_VIEW, action: 'View Audit Logs' },
      { code: SYSTEM_PERMISSIONS.REPORTS_GENERATE, action: 'Generate Reports' },
      { code: SYSTEM_PERMISSIONS.MESSAGING_MANAGE, action: 'Manage Messaging Access & Policies' },
    ],
  },
  {
    module: 'Internal Chat & Messaging',
    permissions: [
      { code: SYSTEM_PERMISSIONS.MESSAGING_USE, action: 'Use Internal Chat & Messaging' },
      { code: SYSTEM_PERMISSIONS.MESSAGING_GROUP_MANAGE, action: 'Create & Manage Chat Groups' },
      { code: SYSTEM_PERMISSIONS.MESSAGING_CROSS_ORG, action: 'Cross-Organisation Messaging' },
    ],
  },
];

export const ROLE_PERMISSION_MAP: Record<string, string[]> = {
  'Platform Super Admin': Object.values(SYSTEM_PERMISSIONS),
  'Organisation Admin': [
    SYSTEM_PERMISSIONS.ORG_MANAGE,
    SYSTEM_PERMISSIONS.CENTRE_MANAGE,
    SYSTEM_PERMISSIONS.DEPARTMENT_MANAGE,
    SYSTEM_PERMISSIONS.SETTINGS_MANAGE,
    SYSTEM_PERMISSIONS.STAFF_READ_ALL,
    SYSTEM_PERMISSIONS.STAFF_WRITE,
    SYSTEM_PERMISSIONS.STAFF_READ_SELF,
    SYSTEM_PERMISSIONS.ROSTER_MANAGE,
    SYSTEM_PERMISSIONS.ROSTER_PUBLISH,
    SYSTEM_PERMISSIONS.ROSTER_VIEW_ALL,
    SYSTEM_PERMISSIONS.ROSTER_VIEW_SELF,
    SYSTEM_PERMISSIONS.GEOFENCE_MANAGE,
    SYSTEM_PERMISSIONS.ATTENDANCE_CHECK_IN,
    SYSTEM_PERMISSIONS.ATTENDANCE_VIEW_ALL,
    SYSTEM_PERMISSIONS.ATTENDANCE_CORRECT,
    SYSTEM_PERMISSIONS.ATTENDANCE_EXCEPTION,
    SYSTEM_PERMISSIONS.DOCTOR_STATUS_VIEW_BOARD,
    SYSTEM_PERMISSIONS.DOCTOR_STATUS_MANAGE_DELEGATION,
    SYSTEM_PERMISSIONS.PAYROLL_CONFIGURE,
    SYSTEM_PERMISSIONS.PAYROLL_PROCESS,
    SYSTEM_PERMISSIONS.PAYROLL_APPROVE,
    SYSTEM_PERMISSIONS.PAYROLL_RELEASE,
    SYSTEM_PERMISSIONS.PAYROLL_VIEW_ALL,
    SYSTEM_PERMISSIONS.PAYROLL_VIEW_SELF,
    SYSTEM_PERMISSIONS.CAMPS_MANAGE,
    SYSTEM_PERMISSIONS.CAMPS_ASSIGN,
    SYSTEM_PERMISSIONS.CAMPS_REGISTER_PATIENT,
    SYSTEM_PERMISSIONS.LEAVE_REQUEST,
    SYSTEM_PERMISSIONS.LEAVE_APPROVE,
    SYSTEM_PERMISSIONS.LEAVE_VIEW_ALL,
    SYSTEM_PERMISSIONS.AUDIT_VIEW,
    SYSTEM_PERMISSIONS.REPORTS_GENERATE,
    SYSTEM_PERMISSIONS.MESSAGING_USE,
    SYSTEM_PERMISSIONS.MESSAGING_MANAGE,
    SYSTEM_PERMISSIONS.MESSAGING_GROUP_MANAGE,
    SYSTEM_PERMISSIONS.MESSAGING_CROSS_ORG,
  ],
  Director: [
    SYSTEM_PERMISSIONS.CENTRE_MANAGE,
    SYSTEM_PERMISSIONS.DEPARTMENT_MANAGE,
    SYSTEM_PERMISSIONS.STAFF_READ_ALL,
    SYSTEM_PERMISSIONS.STAFF_READ_SELF,
    SYSTEM_PERMISSIONS.ROSTER_MANAGE,
    SYSTEM_PERMISSIONS.ROSTER_PUBLISH,
    SYSTEM_PERMISSIONS.ROSTER_VIEW_ALL,
    SYSTEM_PERMISSIONS.ROSTER_VIEW_SELF,
    SYSTEM_PERMISSIONS.GEOFENCE_MANAGE,
    SYSTEM_PERMISSIONS.ATTENDANCE_CHECK_IN,
    SYSTEM_PERMISSIONS.ATTENDANCE_VIEW_ALL,
    SYSTEM_PERMISSIONS.ATTENDANCE_CORRECT,
    SYSTEM_PERMISSIONS.ATTENDANCE_EXCEPTION,
    SYSTEM_PERMISSIONS.DOCTOR_STATUS_VIEW_BOARD,
    SYSTEM_PERMISSIONS.DOCTOR_STATUS_SELF,
    SYSTEM_PERMISSIONS.DOCTOR_STATUS_MANAGE_DELEGATION,
    SYSTEM_PERMISSIONS.PAYROLL_APPROVE,
    SYSTEM_PERMISSIONS.PAYROLL_VIEW_ALL,
    SYSTEM_PERMISSIONS.PAYROLL_VIEW_SELF,
    SYSTEM_PERMISSIONS.CAMPS_MANAGE,
    SYSTEM_PERMISSIONS.CAMPS_ASSIGN,
    SYSTEM_PERMISSIONS.CAMPS_REGISTER_PATIENT,
    SYSTEM_PERMISSIONS.LEAVE_APPROVE,
    SYSTEM_PERMISSIONS.LEAVE_VIEW_ALL,
    SYSTEM_PERMISSIONS.AUDIT_VIEW,
    SYSTEM_PERMISSIONS.REPORTS_GENERATE,
    SYSTEM_PERMISSIONS.MESSAGING_USE,
    SYSTEM_PERMISSIONS.MESSAGING_GROUP_MANAGE,
  ],
  'HR Manager': [
    SYSTEM_PERMISSIONS.DEPARTMENT_MANAGE,
    SYSTEM_PERMISSIONS.STAFF_READ_ALL,
    SYSTEM_PERMISSIONS.STAFF_WRITE,
    SYSTEM_PERMISSIONS.STAFF_READ_SELF,
    SYSTEM_PERMISSIONS.ROSTER_MANAGE,
    SYSTEM_PERMISSIONS.ROSTER_PUBLISH,
    SYSTEM_PERMISSIONS.ROSTER_VIEW_ALL,
    SYSTEM_PERMISSIONS.ROSTER_VIEW_SELF,
    SYSTEM_PERMISSIONS.ATTENDANCE_CHECK_IN,
    SYSTEM_PERMISSIONS.ATTENDANCE_VIEW_ALL,
    SYSTEM_PERMISSIONS.ATTENDANCE_CORRECT,
    SYSTEM_PERMISSIONS.ATTENDANCE_EXCEPTION,
    SYSTEM_PERMISSIONS.DOCTOR_STATUS_VIEW_BOARD,
    SYSTEM_PERMISSIONS.PAYROLL_VIEW_SELF,
    SYSTEM_PERMISSIONS.CAMPS_ASSIGN,
    SYSTEM_PERMISSIONS.CAMPS_REGISTER_PATIENT,
    SYSTEM_PERMISSIONS.LEAVE_APPROVE,
    SYSTEM_PERMISSIONS.LEAVE_VIEW_ALL,
    SYSTEM_PERMISSIONS.REPORTS_GENERATE,
    SYSTEM_PERMISSIONS.MESSAGING_USE,
    SYSTEM_PERMISSIONS.MESSAGING_GROUP_MANAGE,
  ],
  'Payroll Manager': [
    SYSTEM_PERMISSIONS.STAFF_READ_ALL,
    SYSTEM_PERMISSIONS.STAFF_READ_SELF,
    SYSTEM_PERMISSIONS.ATTENDANCE_VIEW_ALL,
    SYSTEM_PERMISSIONS.PAYROLL_CONFIGURE,
    SYSTEM_PERMISSIONS.PAYROLL_PROCESS,
    SYSTEM_PERMISSIONS.PAYROLL_VIEW_ALL,
    SYSTEM_PERMISSIONS.PAYROLL_VIEW_SELF,
    SYSTEM_PERMISSIONS.REPORTS_GENERATE,
    SYSTEM_PERMISSIONS.MESSAGING_USE,
    SYSTEM_PERMISSIONS.MESSAGING_GROUP_MANAGE,
  ],
  Accountant: [
    SYSTEM_PERMISSIONS.STAFF_READ_ALL,
    SYSTEM_PERMISSIONS.STAFF_READ_SELF,
    SYSTEM_PERMISSIONS.PAYROLL_PROCESS,
    SYSTEM_PERMISSIONS.PAYROLL_VIEW_ALL,
    SYSTEM_PERMISSIONS.PAYROLL_VIEW_SELF,
    SYSTEM_PERMISSIONS.REPORTS_GENERATE,
    SYSTEM_PERMISSIONS.MESSAGING_USE,
  ],
  Doctor: [
    SYSTEM_PERMISSIONS.STAFF_READ_SELF,
    SYSTEM_PERMISSIONS.ROSTER_VIEW_ALL,
    SYSTEM_PERMISSIONS.ROSTER_VIEW_SELF,
    SYSTEM_PERMISSIONS.ROSTER_SWAP_REQUEST,
    SYSTEM_PERMISSIONS.ATTENDANCE_CHECK_IN,
    SYSTEM_PERMISSIONS.DOCTOR_STATUS_SELF,
    SYSTEM_PERMISSIONS.DOCTOR_STATUS_VIEW_BOARD,
    SYSTEM_PERMISSIONS.DOCTOR_STATUS_MANAGE_DELEGATION,
    SYSTEM_PERMISSIONS.LEAVE_REQUEST,
    SYSTEM_PERMISSIONS.PAYROLL_VIEW_SELF,
    SYSTEM_PERMISSIONS.MESSAGING_USE,
    SYSTEM_PERMISSIONS.MESSAGING_GROUP_MANAGE,
  ],
  Nurse: [
    SYSTEM_PERMISSIONS.STAFF_READ_SELF,
    SYSTEM_PERMISSIONS.ROSTER_VIEW_ALL,
    SYSTEM_PERMISSIONS.ROSTER_VIEW_SELF,
    SYSTEM_PERMISSIONS.ROSTER_SWAP_REQUEST,
    SYSTEM_PERMISSIONS.ATTENDANCE_CHECK_IN,
    SYSTEM_PERMISSIONS.DOCTOR_STATUS_VIEW_BOARD,
    SYSTEM_PERMISSIONS.DOCTOR_STATUS_DELEGATE,
    SYSTEM_PERMISSIONS.LEAVE_REQUEST,
    SYSTEM_PERMISSIONS.PAYROLL_VIEW_SELF,
    SYSTEM_PERMISSIONS.CAMPS_REGISTER_PATIENT,
    SYSTEM_PERMISSIONS.MESSAGING_USE,
  ],
  Receptionist: [
    SYSTEM_PERMISSIONS.STAFF_READ_SELF,
    SYSTEM_PERMISSIONS.ROSTER_VIEW_ALL,
    SYSTEM_PERMISSIONS.ROSTER_VIEW_SELF,
    SYSTEM_PERMISSIONS.ATTENDANCE_CHECK_IN,
    SYSTEM_PERMISSIONS.DOCTOR_STATUS_VIEW_BOARD,
    SYSTEM_PERMISSIONS.DOCTOR_STATUS_DELEGATE,
    SYSTEM_PERMISSIONS.LEAVE_REQUEST,
    SYSTEM_PERMISSIONS.PAYROLL_VIEW_SELF,
    SYSTEM_PERMISSIONS.CAMPS_REGISTER_PATIENT,
    SYSTEM_PERMISSIONS.MESSAGING_USE,
  ],
  'Lab Technician': [
    SYSTEM_PERMISSIONS.STAFF_READ_SELF,
    SYSTEM_PERMISSIONS.ROSTER_VIEW_SELF,
    SYSTEM_PERMISSIONS.ATTENDANCE_CHECK_IN,
    SYSTEM_PERMISSIONS.LEAVE_REQUEST,
    SYSTEM_PERMISSIONS.PAYROLL_VIEW_SELF,
    SYSTEM_PERMISSIONS.MESSAGING_USE,
  ],
  'Camp Coordinator': [
    SYSTEM_PERMISSIONS.STAFF_READ_SELF,
    SYSTEM_PERMISSIONS.CAMPS_MANAGE,
    SYSTEM_PERMISSIONS.CAMPS_ASSIGN,
    SYSTEM_PERMISSIONS.CAMPS_REGISTER_PATIENT,
    SYSTEM_PERMISSIONS.ATTENDANCE_CHECK_IN,
    SYSTEM_PERMISSIONS.LEAVE_REQUEST,
    SYSTEM_PERMISSIONS.PAYROLL_VIEW_SELF,
    SYSTEM_PERMISSIONS.MESSAGING_USE,
    SYSTEM_PERMISSIONS.MESSAGING_GROUP_MANAGE,
  ],
  'General Staff': [
    SYSTEM_PERMISSIONS.STAFF_READ_SELF,
    SYSTEM_PERMISSIONS.ROSTER_VIEW_SELF,
    SYSTEM_PERMISSIONS.ROSTER_SWAP_REQUEST,
    SYSTEM_PERMISSIONS.ATTENDANCE_CHECK_IN,
    SYSTEM_PERMISSIONS.LEAVE_REQUEST,
    SYSTEM_PERMISSIONS.PAYROLL_VIEW_SELF,
    SYSTEM_PERMISSIONS.MESSAGING_USE,
  ],
  'External User': [
    SYSTEM_PERMISSIONS.MESSAGING_USE,
  ],
};

/**
 * Checks if the user's active context has the requested permission.
 */
export function hasPermission(
  context: OrgContext,
  permissionCode: PermissionCode | string
): boolean {
  if (context.roles.includes('Platform Super Admin') || context.roles.includes('Organisation Admin')) {
    return true; // Org Admin has full operational coverage for tenant
  }
  return context.permissions.includes(permissionCode);
}

export interface DynamicRoleDefinition {
  name: string;
  isActive?: boolean;
  permissions: string[];
}

export const PLATFORM_MODULES = [
  { key: 'staff', name: 'Staff Directory', description: 'Hospital employee profiles, categories & onboarding' },
  { key: 'rosters', name: 'Duty Rosters', description: 'Clinical & shift scheduling and swap approvals' },
  { key: 'attendance', name: 'Attendance & Geofencing', description: 'GPS punches, regularisation, and overtime tracking' },
  { key: 'biometrics', name: 'Biometric Terminals (EasyTimePro)', description: 'Plug-in eSSL/ZKTeco ADMS push, EasyTimePro webhook/batch sync & inbound verification queue' },
  { key: 'leave', name: 'Leave & Comp-Off', description: 'Leave balances, applications & encashment workflows' },
  { key: 'payroll', name: 'Payroll', description: 'Indian statutory EPF/ESI/PT/TDS runs, payslips & overtime payouts' },
  { key: 'camps', name: 'Medical Camps', description: 'Outreach eye/health screening camps, slots & patient registration' },
  { key: 'doctor_availability', name: 'Doctor Availability', description: 'Live cabin/OT clinician availability & delegations' },
  { key: 'messaging', name: 'Chat & Messaging', description: 'Real-time internal 1-on-1 & group messaging' },
  { key: 'circulars', name: 'Circulars & Notifications', description: 'Hospital notices, announcements & targeted alerts' },
  { key: 'reports', name: 'Reports', description: 'Operational, statutory & payroll analytics exports' },
  { key: 'ai_assistant', name: 'Drishti AI Assistant', description: 'Prasad Netralaya AI assistant for staff Q&A, leave/attendance requests, rosters, doctor cabins & HR approvals' },
] as const;

export type PlatformModuleKey = (typeof PLATFORM_MODULES)[number]['key'];

/**
 * Resolves effective permissions from an array of role names, merging DB-defined custom roles and extra user permissions.
 */
export function resolveEffectivePermissions(
  roles: string[],
  customPermissions: string[] = [],
  dynamicRoleDefinitions: DynamicRoleDefinition[] = []
): string[] {
  const permSet = new Set<string>(customPermissions);
  for (const role of roles) {
    const dyn = dynamicRoleDefinitions.find(
      d => d.name.toLowerCase() === String(role).toLowerCase() && (d as any).organisationId
    ) || dynamicRoleDefinitions.find(d => d.name.toLowerCase() === String(role).toLowerCase());
    if (dyn) {
      if (dyn.isActive === false) continue;
      for (const p of dyn.permissions || []) {
        permSet.add(p);
      }
      if ((dyn.permissions || []).length > 0) continue;
    }
    const perms = ROLE_PERMISSION_MAP[role] || [];
    for (const p of perms) {
      permSet.add(p);
    }
  }
  return Array.from(permSet);
}

/**
 * Asserts strict tenant isolation: throws an error if resource tenant does not match context.
 */
export function assertTenantIsolation(resourceOrgId: string, contextOrgId: string): void {
  if (resourceOrgId !== contextOrgId) {
    throw new Error(
      `Tenant Isolation Violation: Attempted to access resource of org ${resourceOrgId} from context ${contextOrgId}`
    );
  }
}
