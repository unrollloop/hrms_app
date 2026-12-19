// Identity & Tenancy Models
export type OrganisationStatus = 'active' | 'suspended' | 'archived';
export type UserStatus = 'active' | 'disabled';
export type MembershipStatus = 'active' | 'resigned' | 'terminated';

export type EmploymentType =
  | 'permanent'
  | 'probationary'
  | 'visiting_consultant'
  | 'locum'
  | 'contract'
  | 'part_time'
  | 'per_day'
  | 'per_shift'
  | 'hourly'
  | 'commission';

export type StaffCategory =
  | 'Admin'
  | 'Director'
  | 'Doctor – Consultant'
  | 'Doctor – Fellow / PG'
  | 'Nursing'
  | 'Optometry'
  | 'Office'
  | 'Reception'
  | 'PRO'
  | 'Group D'
  | 'Counsellors'
  | 'Accountant'
  | 'OPD Assistant'
  | 'doctor'
  | 'consultant'
  | 'nurse'
  | 'lab_technician'
  | 'receptionist'
  | 'hr'
  | 'accountant'
  | 'pharmacist'
  | 'camp_coordinator'
  | 'general_staff'
  | string;

export interface StaffCategoryRecord {
  id: string;
  organisationId: string | null;
  code: string;
  name: string;
  description?: string;
  isSystem: boolean;
  isActive: boolean;
  sortOrder: number;
  createdAt?: string;
}

export interface User {
  id: string;
  email: string;
  passwordHash?: string;
  phoneE164?: string | null;
  phoneVerified?: boolean;
  isPlatformSuperadmin: boolean;
  status: UserStatus;
  createdAt: string;
  updatedAt: string;
}

export interface Person {
  id: string;
  userId: string;
  firstName: string;
  lastName: string;
  phone: string;
  phoneE164?: string | null;
  phoneVerified?: boolean;
  dateOfBirth?: string;
  gender?: 'male' | 'female' | 'other';
  avatarUrl?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  createdAt: string;
}

export interface Organisation {
  id: string;
  name: string;
  code: string;
  logoUrl?: string;
  status: OrganisationStatus;
  createdAt: string;
  updatedAt: string;
}

export interface Centre {
  id: string;
  organisationId: string;
  name: string;
  code: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  isActive: boolean;
  createdAt: string;
}

export interface Department {
  id: string;
  organisationId: string;
  centreId?: string;
  name: string;
  code: string;
  isClinical: boolean;
  createdAt: string;
}

export interface OrganisationMembership {
  id: string;
  organisationId: string;
  personId: string;
  staffCode: string;
  primaryCentreId?: string;
  staffCategoryId?: string;
  staffCategory?: string;
  designation?: string;
  status: MembershipStatus;
  joinedAt: string;
  createdAt: string;
  // Hydrated references
  person?: Person;
  organisation?: Organisation;
  contracts?: EmploymentContract[];
  roles?: Role[];
}

export interface EmploymentContract {
  id: string;
  membershipId: string;
  employmentType: EmploymentType;
  designation: string;
  departmentId: string;
  centreId?: string;
  reportingManagerId?: string;
  startDate: string;
  endDate?: string;
  isActive: boolean;
}

// Roles & Permissions
export interface Permission {
  id: string;
  code: string;
  description: string;
  module: string;
}

export interface Role {
  id: string;
  organisationId?: string; // null for platform-wide roles
  name: string;
  description: string;
  isSystem: boolean;
  permissions?: Permission[];
}

export interface OrgContext {
  organisationId: string;
  membershipId: string;
  personId: string;
  roles: string[];
  permissions: string[];
}

// Duty Roster & Shifts
export interface ShiftDefinition {
  id: string;
  organisationId: string;
  name: string;
  code: string;
  startTime: string; // "HH:mm"
  endTime: string;   // "HH:mm"
  isOvernight: boolean;
  breakDurationMinutes: number;
  graceMinutes?: number;
  colorHex: string;
  isActive: boolean;
  appliesToCategories?: string[];
}

export type RosterStatus = 'draft' | 'published' | 'archived';

export interface DutyRoster {
  id: string;
  organisationId: string;
  centreId?: string;
  departmentId?: string;
  name: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  status: RosterStatus;
  publishedAt?: string;
  publishedBy?: string;
  createdAt: string;
}

export interface DutyRosterAssignment {
  id: string;
  rosterId: string;
  membershipId: string;
  shiftId: string;
  date: string; // YYYY-MM-DD
  status: 'scheduled' | 'swapped' | 'cancelled' | 'completed';
  notes?: string;
  // Hydrated
  shift?: ShiftDefinition;
  membership?: OrganisationMembership;
}

export interface ShiftSwapRequest {
  id: string;
  organisationId: string;
  requesterAssignmentId: string;
  targetAssignmentId: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  requestedBy: string;
  approvedBy?: string;
  approvedAt?: string;
  createdAt: string;
}

// Geofencing & Attendance
export interface Geofence {
  id: string;
  organisationId: string;
  centreId: string;
  name: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  toleranceMeters: number;
  maxAccuracyThreshold: number;
  selfieRequired: boolean;
  isActive: boolean;
  createdAt: string;
}

export type AttendanceEventType = 'check_in' | 'check_out' | 'break_start' | 'break_end';
export type AttendanceEventStatus =
  | 'verified'
  | 'rejected_outside'
  | 'rejected_accuracy'
  | 'rejected_stale'
  | 'exception_approved';

export interface AttendanceEvent {
  id: string;
  organisationId: string;
  membershipId: string;
  shiftAssignmentId?: string;
  geofenceId?: string;
  eventType: AttendanceEventType;
  clientTimestamp: string;
  serverTimestamp: string;
  latitude: number;
  longitude: number;
  accuracy: number;
  calculatedDistance: number;
  status: AttendanceEventStatus;
  selfieUrl?: string;
  riskFlags?: string[];
  createdAt: string;
}

export interface AttendanceCorrection {
  id: string;
  organisationId: string;
  attendanceEventId: string;
  originalStatus: string;
  newStatus: string;
  reason: string;
  correctedBy: string;
  correctedAt: string;
}

// Doctor Availability
export type DoctorAvailabilityStatusCode =
  | 'available_cabin'
  | 'in_opd'
  | 'in_consultation'
  | 'in_ot'
  | 'emergency'
  | 'temporarily_unavailable'
  | 'off_duty'
  | 'on_leave';

export interface DoctorAvailabilityStatus {
  id: string;
  organisationId: string;
  membershipId: string;
  currentStatus: DoctorAvailabilityStatusCode;
  cabinNumber?: string;
  nextAvailableAt?: string;
  updatedByMembershipId: string;
  isDelegatedUpdate: boolean;
  updatedAt: string;
  // Hydrated
  doctorName?: string;
  speciality?: string;
  updatedByName?: string;
}

export interface DoctorStatusDelegation {
  id: string;
  organisationId: string;
  doctorMembershipId: string;
  delegateMembershipId: string;
  allowedStatuses: DoctorAvailabilityStatusCode[];
  startsAt: string;
  expiresAt: string;
  isRevoked: boolean;
  createdBy: string;
  createdAt: string;
  // Hydrated
  doctorName?: string;
  delegateName?: string;
}

// Indian Statutory Payroll
export interface SalaryStructure {
  id: string;
  organisationId: string;
  name: string;
  basicPercentage: number;
  hraPercentage: number;
  daPercentage: number;
  specialAllowanceFixedPaise: number;
  createdAt: string;
}

export interface EmployeeSalaryAssignment {
  id: string;
  organisationId: string;
  membershipId: string;
  structureId?: string;
  ctcMonthlyPaise: number;
  consultationFeePerOpdPaise?: number;
  procedureFeeSharePercentage?: number;
  effectiveFrom: string;
  isActive: boolean;
}

export type PayrollRunStatus = 'draft' | 'approved' | 'released' | 'closed';

export interface PayrollRun {
  id: string;
  organisationId: string;
  payrollMonth: string; // YYYY-MM
  totalEmployees: number;
  totalGrossPaise: number;
  totalDeductionsPaise: number;
  totalNetPaise: number;
  status: PayrollRunStatus;
  approvedBy?: string;
  approvedAt?: string;
  createdAt: string;
}

export interface PayrollEmployeeRecord {
  id: string;
  payrollRunId: string;
  membershipId: string;
  grossEarningsPaise: number;
  basicPaise: number;
  hraPaise: number;
  daPaise: number;
  specialAllowancePaise: number;
  nightShiftAllowancePaise: number;
  overtimePaise: number;
  totalDeductionsPaise: number;
  epfEmployeePaise: number;
  epfEmployerPaise: number;
  esiEmployeePaise: number;
  esiEmployerPaise: number;
  ptPaise: number;
  tdsPaise: number;
  netPayablePaise: number;
  calculationBreakdownJson: string;
}

// Medical Camps
export type CampStatus = 'draft' | 'published' | 'completed' | 'cancelled';

export interface MedicalCamp {
  id: string;
  organisationId: string;
  title: string;
  venueName: string;
  address: string;
  latitude: number;
  longitude: number;
  campDate: string; // YYYY-MM-DD
  startTime: string;
  endTime: string;
  isPublic: boolean;
  status: CampStatus;
  createdAt: string;
}

export interface CampSlot {
  id: string;
  campId: string;
  slotTime: string; // "09:00 - 10:00"
  maxCapacity: number;
  bookedCount: number;
}

export interface CampRegistration {
  id: string;
  campId: string;
  slotId: string;
  patientName: string;
  patientPhone: string;
  age: number;
  gender: 'male' | 'female' | 'other';
  tokenNumber: string;
  status: 'registered' | 'checked_in' | 'completed' | 'no_show';
  registeredAt: string;
  slotTime?: string;
  notes?: string;
}

// Audit Logs
export interface AuditLog {
  id: string;
  organisationId: string;
  entityType: string;
  entityId: string;
  action: 'CREATE' | 'UPDATE' | 'DELETE' | 'CORRECT' | 'OVERRIDE';
  oldValues?: string;
  newValues?: string;
  reason?: string;
  performedBy: string;
  ipAddress?: string;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Internal Chat & Messaging Models
// ---------------------------------------------------------------------------

export type MessagingAccessType = 'enabled' | 'disabled' | 'revoked';
export type MessagingGrantScope = 'organisation' | 'centre' | 'department' | 'cross_org' | 'direct';
export type ConversationType = 'direct' | 'group';
export type ConversationScope = 'organisation' | 'centre' | 'department' | 'custom' | 'cross_org' | 'external';
export type ConversationMemberRole = 'admin' | 'member';
export type MessageDeliveryStatus = 'sent' | 'delivered' | 'read';

export interface MessagingPolicy {
  id: string;
  organisationId: string; // 'GLOBAL' for platform policy
  messagingEnabled: boolean;
  crossOrgEnabled: boolean;
  allowGroupCreation: boolean;
  autoGrantNewStaff: boolean;
  allowedCrossOrgIds: string[];
  editWindowSeconds: number;
  retentionDays: number;
  attachmentRetentionDays: number;
  maxAttachmentSizeBytes: number;
  allowedMimeTypes: string[];
  rateLimitPerMinute: number;
  updatedBy: string;
  updatedAt: string;
}

export interface MessagingEntitlement {
  id: string;
  userId: string;
  organisationId: string;
  status: MessagingAccessType;
  canCreateGroups: boolean;
  canSendAttachments: boolean;
  canMessageCrossOrg: boolean;
  grantedBy: string;
  grantedByLabel?: string;
  revokedBy?: string;
  revokedAt?: string;
  expiresAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MessagingAccessGrant {
  id: string;
  organisationId: string;
  granteeUserId: string;
  targetUserId?: string;
  grantType: 'external_user' | 'cross_org' | 'direct_pair';
  scope: MessagingGrantScope;
  centreId?: string;
  departmentId?: string;
  status: 'active' | 'revoked' | 'expired';
  grantedBy: string;
  grantedByLabel?: string;
  revokedBy?: string;
  revokedAt?: string;
  reason?: string;
  expiresAt?: string;
  createdAt: string;
}

export interface ConversationPermissions {
  onlyAdminsCanPost: boolean;
  onlyAdminsCanAddMembers: boolean;
  allowAttachments: boolean;
  isPrivate: boolean;
}

export interface Conversation {
  id: string;
  organisationId: string;
  type: ConversationType;
  scopeType: ConversationScope;
  scopeId?: string;
  name?: string;
  description?: string;
  directKey?: string;
  permissions: ConversationPermissions;
  isCrossOrg: boolean;
  isArchived: boolean;
  createdBy: string;
  lastMessageAt?: string;
  lastMessagePreview?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationMember {
  id: string;
  conversationId: string;
  userId: string;
  organisationId?: string;
  role: ConversationMemberRole;
  isMuted: boolean;
  lastReadSeq: number;
  joinedAt: string;
  addedBy: string;
  leftAt?: string;
  removedBy?: string;
}

export interface ChatMessage {
  id: string;
  seq: number;
  conversationId: string;
  organisationId: string;
  senderUserId: string;
  senderName?: string;
  senderRole?: string;
  body: string;
  replyToMessageId?: string;
  replyToSnippet?: {
    id: string;
    senderName: string;
    body: string;
  };
  idempotencyKey?: string;
  editedAt?: string;
  isRetracted: boolean;
  retractedAt?: string;
  retractedBy?: string;
  createdAt: string;
  attachments?: MessageAttachment[];
  reactions?: Array<{ emoji: string; count: number; userIds: string[]; reactedByMe?: boolean }>;
  receiptStatus?: MessageDeliveryStatus;
  readByUserIds?: string[];
  deliveredToUserIds?: string[];
}

export interface MessageReceipt {
  id: string;
  messageId: string;
  conversationId: string;
  userId: string;
  deliveredAt?: string;
  readAt?: string;
}

export interface MessageReaction {
  id: string;
  messageId: string;
  conversationId: string;
  userId: string;
  emoji: string;
  createdAt: string;
}

export interface MessageAttachment {
  id: string;
  messageId: string;
  conversationId: string;
  organisationId: string;
  uploadedBy: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  scanStatus: 'clean' | 'quarantined' | 'pending';
  scanDetails?: string;
  retentionExpiresAt: string;
  downloadPath: string; // Strictly private authenticated API endpoint, never public URL
  createdAt: string;
}

export interface GroupMembershipHistoryEntry {
  id: string;
  conversationId: string;
  targetUserId: string;
  targetUserName?: string;
  action: 'created' | 'member_added' | 'member_removed' | 'member_left' | 'role_changed' | 'permissions_updated' | 'group_updated';
  actorUserId: string;
  actorUserName?: string;
  details?: string;
  createdAt: string;
}

export interface MessagingNotification {
  id: string;
  userId: string;
  organisationId: string;
  conversationId: string;
  messageId?: string;
  title: string;
  previewMasked: boolean;
  bodyPreview?: string;
  channel: 'in_app' | 'web_push' | 'android_push' | 'ios_push';
  isRead: boolean;
  createdAt: string;
}

export interface MessagingAuditEvent {
  id: string;
  organisationId: string;
  actorUserId: string;
  actorName?: string;
  targetUserId?: string;
  targetName?: string;
  conversationId?: string;
  eventType: string;
  summary: string;
  metadataJson?: string;
  createdAt: string;
}

export interface UserMessagingPreferences {
  userId: string;
  showOnlineStatus: boolean;
  showLastSeen: boolean;
  readReceiptsEnabled: boolean;
  inAppNotifications: boolean;
  webPushEnabled: boolean;
  androidPushEnabled: boolean;
  iosPushEnabled: boolean;
  hideLockScreenPreview: boolean;
  muteAll: boolean;
  updatedAt: string;
}

// Missed Attendance Regularisation & Overtime Management
export type MissedAttendanceEventType = 'check_in' | 'check_out' | 'both';
export type RegularisationStatus =
  | 'draft'
  | 'submitted'
  | 'under_review'
  | 'clarification_required'
  | 'approved'
  | 'rejected'
  | 'cancelled';

export type ApproverRoleType =
  | 'reporting_manager'
  | 'department_head'
  | 'hr'
  | 'director'
  | 'organisation_admin';

export interface AttendanceRegularisationPolicy {
  id: string;
  organisationId: string;
  approvalMode: 'single' | 'multi';
  approvalStages: ApproverRoleType[];
  updatePayrollOnApproval: boolean;
  effectiveFrom: string;
  effectiveTo?: string;
  isActive: boolean;
  updatedBy: string;
  updatedAt: string;
}

export interface WorkflowApprovalStep {
  stageOrder: number;
  approverRole: ApproverRoleType;
  status: 'pending' | 'approved' | 'rejected' | 'clarification_required' | 'skipped';
  actorMembershipId?: string;
  actorName?: string;
  comment?: string;
  actedAt?: string;
}

export interface WorkflowAuditEntry {
  id: string;
  action: string;
  actorMembershipId: string;
  actorPersonId?: string;
  actorName: string;
  comment?: string;
  fromStatus?: string;
  toStatus: string;
  timestamp: string;
}

export interface AttendanceRegularisationRequest {
  id: string;
  organisationId: string;
  centreId?: string;
  departmentId?: string;
  membershipId: string;
  attendanceDate: string; // YYYY-MM-DD
  missedEvent: MissedAttendanceEventType;
  requestedCheckInAt?: string;
  requestedCheckOutAt?: string;
  reason: string;
  approverMessage?: string;
  attachmentName?: string;
  attachmentMimeType?: string;
  attachmentDataUrl?: string;
  status: RegularisationStatus;
  currentStageIndex: number;
  approvalSteps: WorkflowApprovalStep[];
  history: WorkflowAuditEntry[];
  rejectionReason?: string;
  clarificationNote?: string;
  approvedBy?: string;
  approvedByName?: string;
  approvedAt?: string;
  correctionEventIds: string[];
  initiatedByAdmin: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AttendanceDailySummary {
  id: string;
  organisationId: string;
  membershipId: string;
  centreId?: string;
  departmentId?: string;
  date: string;
  status: 'present' | 'partial' | 'absent' | 'on_leave' | 'regularized' | 'holiday' | 'weekly_off';
  checkInAt?: string;
  checkOutAt?: string;
  totalWorkedMinutes: number;
  isRegularized: boolean;
  regularisationRequestId?: string;
  payrollPayableDayValue: number;
  updatedAt: string;
}

export type OvertimeDayType = 'weekday' | 'weekly_off' | 'holiday';
export type OvertimeRoundingMode = 'nearest' | 'down' | 'up';
export type OvertimeRequestStatus =
  | 'draft'
  | 'submitted'
  | 'under_review'
  | 'approved'
  | 'rejected'
  | 'cancelled'
  | 'paid';

export interface OvertimeRateOverride {
  key: string; // departmentId or staffCategoryId/name
  label?: string;
  weekdayRatePaise: number;
  weeklyOffRatePaise: number;
  holidayRatePaise: number;
  minDurationMinutes?: number;
  monthlyMaxHours?: number;
}

export interface OvertimePolicy {
  id: string;
  organisationId: string;
  name: string;
  effectiveFrom: string;
  effectiveTo?: string;
  isActive: boolean;
  minDurationMinutes: number;
  roundingIntervalMinutes: number;
  roundingMode: OvertimeRoundingMode;
  weekdayRatePaise: number;
  weeklyOffRatePaise: number;
  holidayRatePaise: number;
  departmentOverrides: OvertimeRateOverride[];
  categoryOverrides: OvertimeRateOverride[];
  approvalMode: 'single' | 'multi';
  approvalStages: ApproverRoleType[];
  requireEvidence: boolean;
  monthlyMaxHours: number;
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface OvertimeRequest {
  id: string;
  organisationId: string;
  centreId?: string;
  departmentId?: string;
  staffCategoryId?: string;
  staffCategory?: string;
  membershipId: string;
  date: string; // YYYY-MM-DD
  payrollMonth: string; // YYYY-MM
  dayType: OvertimeDayType;
  shiftId?: string;
  shiftName?: string;
  assignedShiftEnd?: string;
  actualStartAt: string;
  actualEndAt: string;
  approvedBreakMinutes: number;
  autoCalculatedHours: number;
  requestedHours: number;
  approvedHours?: number;
  adjustmentReason?: string;
  policyId: string;
  ratePaisePerHour: number;
  payablePaise: number;
  reason: string;
  evidenceName?: string;
  evidenceMimeType?: string;
  evidenceDataUrl?: string;
  status: OvertimeRequestStatus;
  currentStageIndex: number;
  approvalSteps: WorkflowApprovalStep[];
  history: WorkflowAuditEntry[];
  rejectionReason?: string;
  clarificationNote?: string;
  approvalReference?: string;
  approvedBy?: string;
  approvedByName?: string;
  approvedAt?: string;
  payrollRunId?: string;
  supplementaryAdjustmentId?: string;
  paidAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SupplementaryPayrollAdjustment {
  id: string;
  organisationId: string;
  membershipId: string;
  payrollMonth: string;
  releasedPayrollRunId: string;
  overtimeRequestId: string;
  overtimeHours: number;
  ratePaisePerHour: number;
  amountPaise: number;
  reason: string;
  status: 'pending' | 'approved' | 'paid';
  approvedBy?: string;
  approvedAt?: string;
  settledInPayrollRunId?: string;
  paidAt?: string;
  createdAt: string;
}

// ============================================================================
// Mobile Device & SIM Binding for Attendance
// ============================================================================

export type AttendanceChannelPolicyType =
  | 'app_only'
  | 'web_allowed'
  | 'mobile_and_web'
  | 'attendance_disabled';

export type DevicePlatformType = 'android' | 'ios';

export type SimVerificationStatus =
  | 'Verified'
  | 'Verification Required'
  | 'SIM Change Detected'
  | 'SIM Removed / Unavailable'
  | 'Device Integrity Failed'
  | 'Re-registration Pending'
  | 'Suspended'
  | 'Revoked';

export type DeviceRegistrationStatus =
  | 'active'
  | 'verification_required'
  | 'reregistration_pending'
  | 'suspended'
  | 'revoked';

export type SimSignalAvailability =
  | 'supported'
  | 'unavailable_os_restricted'
  | 'no_sim';

export interface SimSlotContinuitySignal {
  slotIndex?: number;
  carrierName?: string;
  mccMnc?: string;
  subscriptionToken?: string;
  isEsim?: boolean;
  isDataActive?: boolean;
}

export interface OrganisationAttendanceChannelPolicy {
  organisationId: string;
  defaultChannelPolicy: AttendanceChannelPolicyType;
  maxDevicesPerEmployee: number;
  requireAdminApprovalOnReregistration: boolean;
  otpTtlSeconds: number;
  credentialTtlSeconds: number;
  retentionDays: number;
  securityRecipientRoles: string[];
  updatedBy: string;
  updatedAt: string;
}

export interface MembershipAttendanceChannelOverride {
  id: string;
  organisationId: string;
  membershipId: string;
  channelPolicy: AttendanceChannelPolicyType;
  reason?: string;
  updatedBy: string;
  updatedAt: string;
  createdAt: string;
}

export interface AttendanceDeviceRegistration {
  id: string;
  userId: string;
  personId: string;
  organisationId: string;
  membershipId: string;
  installationId: string;
  platform: DevicePlatformType;
  deviceModel: string;
  osVersion: string;
  appVersion: string;
  deviceName?: string;
  verifiedMobileMasked: string;
  verifiedMobileHash: string;
  publicKeyPemOrJwk: string;
  publicKeyFingerprint: string;
  keyVersion: number;
  keyStorageMechanism: 'android_keystore' | 'apple_secure_enclave' | 'apple_keychain';
  attestationProvider: 'google_play_integrity' | 'apple_app_attest' | 'apple_device_check';
  attestationStatus: 'verified' | 'failed' | 'pending';
  attestationResultEncrypted: string;
  simContinuityEncrypted: string;
  simSignalAvailability: SimSignalAvailability;
  isDualSimDevice: boolean;
  isEsimPresent: boolean;
  simStatus: SimVerificationStatus;
  registrationStatus: DeviceRegistrationStatus;
  failedVerificationAttempts: number;
  registeredAt: string;
  lastSeenAt: string;
  lastVerifiedAt?: string;
  revokedAt?: string;
  revokedBy?: string;
  revocationReason?: string;
  suspendedAt?: string;
  suspendedBy?: string;
  suspensionReason?: string;
}

