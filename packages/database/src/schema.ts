import { sqliteTable, text, integer, real, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

// 1. Identity & Tenancy
export const organisations = sqliteTable('organisations', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  code: text('code').notNull().unique(),
  logoUrl: text('logo_url'),
  status: text('status').notNull().default('active'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const centres = sqliteTable('centres', {
  id: text('id').primaryKey(),
  organisationId: text('organisation_id').notNull().references(() => organisations.id),
  name: text('name').notNull(),
  code: text('code').notNull(),
  address: text('address').notNull(),
  city: text('city').notNull(),
  state: text('state').notNull(),
  pincode: text('pincode').notNull(),
  isActive: integer('is_active').notNull().default(1),
  createdAt: text('created_at').notNull(),
});

export const departments = sqliteTable('departments', {
  id: text('id').primaryKey(),
  organisationId: text('organisation_id').notNull().references(() => organisations.id),
  centreId: text('centre_id').references(() => centres.id),
  name: text('name').notNull(),
  code: text('code').notNull(),
  isClinical: integer('is_clinical').notNull().default(1),
  createdAt: text('created_at').notNull(),
});

export const users = sqliteTable(
  'users',
  {
    id: text('id').primaryKey(),
    email: text('email').notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    phoneE164: text('phone_e164'),
    phoneVerified: integer('phone_verified').notNull().default(0),
    isPlatformSuperadmin: integer('is_platform_superadmin').notNull().default(0),
    mustChangePassword: integer('must_change_password').notNull().default(0),
    status: text('status').notNull().default('active'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  table => ({
    phoneE164UniqueIdx: uniqueIndex('idx_users_phone_e164_unique')
      .on(table.phoneE164)
      .where(sql`${table.phoneE164} IS NOT NULL`),
  })
);

export const persons = sqliteTable(
  'persons',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull().unique().references(() => users.id),
    firstName: text('first_name').notNull(),
    lastName: text('last_name').notNull(),
    phone: text('phone').notNull(),
    phoneE164: text('phone_e164'),
    phoneVerified: integer('phone_verified').notNull().default(0),
    dateOfBirth: text('date_of_birth'),
    gender: text('gender'),
    avatarUrl: text('avatar_url'),
    emergencyContactName: text('emergency_contact_name'),
    emergencyContactPhone: text('emergency_contact_phone'),
    createdAt: text('created_at').notNull(),
  },
  table => ({
    personPhoneE164UniqueIdx: uniqueIndex('idx_persons_phone_e164_unique')
      .on(table.phoneE164)
      .where(sql`${table.phoneE164} IS NOT NULL`),
  })
);

export const staffCategories = sqliteTable('staff_categories', {
  id: text('id').primaryKey(),
  organisationId: text('organisation_id').references(() => organisations.id),
  code: text('code').notNull(),
  name: text('name').notNull(),
  description: text('description'),
  isSystem: integer('is_system').notNull().default(1),
  isActive: integer('is_active').notNull().default(1),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: text('created_at').notNull(),
});

export const organisationMemberships = sqliteTable('organisation_memberships', {
  id: text('id').primaryKey(),
  organisationId: text('organisation_id').notNull().references(() => organisations.id),
  personId: text('person_id').notNull().references(() => persons.id),
  staffCode: text('staff_code').notNull(),
  primaryCentreId: text('primary_centre_id').references(() => centres.id),
  staffCategoryId: text('staff_category_id').references(() => staffCategories.id),
  designation: text('designation'),
  displayName: text('display_name'),
  departmentId: text('department_id').references(() => departments.id),
  departmentName: text('department_name'),
  specialization: text('specialization'),
  isDoctor: integer('is_doctor').default(0),
  status: text('status').notNull().default('active'),
  joinedAt: text('joined_at').notNull(),
  createdAt: text('created_at').notNull(),
});

export const employmentContracts = sqliteTable('employment_contracts', {
  id: text('id').primaryKey(),
  membershipId: text('membership_id').notNull().references(() => organisationMemberships.id),
  employmentType: text('employment_type').notNull(),
  designation: text('designation').notNull(),
  departmentId: text('department_id').notNull().references(() => departments.id),
  centreId: text('centre_id').references(() => centres.id),
  startDate: text('start_date').notNull(),
  endDate: text('end_date'),
  isActive: integer('is_active').notNull().default(1),
});

export const roles = sqliteTable('roles', {
  id: text('id').primaryKey(),
  organisationId: text('organisation_id').references(() => organisations.id),
  name: text('name').notNull(),
  description: text('description').notNull(),
  isSystem: integer('is_system').notNull().default(1),
});

export const permissions = sqliteTable('permissions', {
  id: text('id').primaryKey(),
  code: text('code').notNull().unique(),
  description: text('description').notNull(),
  module: text('module').notNull(),
});

export const rolePermissions = sqliteTable('role_permissions', {
  roleId: text('role_id').notNull().references(() => roles.id),
  permissionId: text('permission_id').notNull().references(() => permissions.id),
});

export const membershipRoles = sqliteTable('membership_roles', {
  membershipId: text('membership_id').notNull().references(() => organisationMemberships.id),
  roleId: text('role_id').notNull().references(() => roles.id),
});

// 2. Duty Roster & Shifts
export const shiftDefinitions = sqliteTable('shift_definitions', {
  id: text('id').primaryKey(),
  organisationId: text('organisation_id').notNull().references(() => organisations.id),
  name: text('name').notNull(),
  code: text('code').notNull(),
  startTime: text('start_time').notNull(),
  endTime: text('end_time').notNull(),
  isOvernight: integer('is_overnight').notNull().default(0),
  breakDurationMinutes: integer('break_duration_minutes').notNull().default(30),
  colorHex: text('color_hex').notNull().default('#3b82f6'),
  isActive: integer('is_active').notNull().default(1),
});

export const dutyRosters = sqliteTable('duty_rosters', {
  id: text('id').primaryKey(),
  organisationId: text('organisation_id').notNull().references(() => organisations.id),
  centreId: text('centre_id').references(() => centres.id),
  departmentId: text('department_id').references(() => departments.id),
  name: text('name').notNull(),
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  status: text('status').notNull().default('draft'),
  publishedAt: text('published_at'),
  publishedBy: text('published_by'),
  createdAt: text('created_at').notNull(),
});

export const dutyRosterAssignments = sqliteTable('duty_roster_assignments', {
  id: text('id').primaryKey(),
  rosterId: text('roster_id').notNull().references(() => dutyRosters.id),
  membershipId: text('membership_id').notNull().references(() => organisationMemberships.id),
  shiftId: text('shift_id').notNull().references(() => shiftDefinitions.id),
  date: text('date').notNull(),
  status: text('status').notNull().default('scheduled'),
  notes: text('notes'),
});

// 3. Geofencing & Attendance
export const geofences = sqliteTable('geofences', {
  id: text('id').primaryKey(),
  organisationId: text('organisation_id').notNull().references(() => organisations.id),
  centreId: text('centre_id').notNull().references(() => centres.id),
  name: text('name').notNull(),
  latitude: real('latitude').notNull(),
  longitude: real('longitude').notNull(),
  radiusMeters: real('radius_meters').notNull(),
  toleranceMeters: real('tolerance_meters').notNull().default(20.0),
  maxAccuracyThreshold: real('max_accuracy_threshold').notNull().default(50.0),
  selfieRequired: integer('selfie_required').notNull().default(1),
  isActive: integer('is_active').notNull().default(1),
  createdAt: text('created_at').notNull(),
});

export const attendanceEvents = sqliteTable('attendance_events', {
  id: text('id').primaryKey(),
  organisationId: text('organisation_id').notNull().references(() => organisations.id),
  membershipId: text('membership_id').notNull().references(() => organisationMemberships.id),
  shiftAssignmentId: text('shift_assignment_id').references(() => dutyRosterAssignments.id),
  geofenceId: text('geofence_id').references(() => geofences.id),
  eventType: text('event_type').notNull(),
  clientTimestamp: text('client_timestamp').notNull(),
  serverTimestamp: text('server_timestamp').notNull(),
  latitude: real('latitude').notNull(),
  longitude: real('longitude').notNull(),
  accuracy: real('accuracy').notNull(),
  calculatedDistance: real('calculated_distance').notNull(),
  status: text('status').notNull(),
  selfieUrl: text('selfie_url'),
  riskFlags: text('risk_flags'),
  createdAt: text('created_at').notNull(),
});

export const attendanceCorrections = sqliteTable('attendance_corrections', {
  id: text('id').primaryKey(),
  organisationId: text('organisation_id').notNull().references(() => organisations.id),
  attendanceEventId: text('attendance_event_id').notNull().references(() => attendanceEvents.id),
  originalStatus: text('original_status').notNull(),
  newStatus: text('new_status').notNull(),
  reason: text('reason').notNull(),
  correctedBy: text('corrected_by').notNull().references(() => persons.id),
  correctedAt: text('corrected_at').notNull(),
});

// 4. Doctor Availability
export const doctorAvailabilityStatuses = sqliteTable('doctor_availability_statuses', {
  id: text('id').primaryKey(),
  organisationId: text('organisation_id').notNull().references(() => organisations.id),
  membershipId: text('membership_id').notNull().references(() => organisationMemberships.id),
  currentStatus: text('current_status').notNull(),
  cabinNumber: text('cabin_number'),
  nextAvailableAt: text('next_available_at'),
  updatedByMembershipId: text('updated_by_membership_id').notNull().references(() => organisationMemberships.id),
  isDelegatedUpdate: integer('is_delegated_update').notNull().default(0),
  updatedAt: text('updated_at').notNull(),
});

export const doctorStatusDelegations = sqliteTable('doctor_status_delegations', {
  id: text('id').primaryKey(),
  organisationId: text('organisation_id').notNull().references(() => organisations.id),
  doctorMembershipId: text('doctor_membership_id').notNull().references(() => organisationMemberships.id),
  delegateMembershipId: text('delegate_membership_id').notNull().references(() => organisationMemberships.id),
  allowedStatuses: text('allowed_statuses').notNull(), // JSON string array
  startsAt: text('starts_at').notNull(),
  expiresAt: text('expires_at').notNull(),
  isRevoked: integer('is_revoked').notNull().default(0),
  createdBy: text('created_by').notNull(),
  createdAt: text('created_at').notNull(),
});

// 5. Indian Statutory Payroll
export const salaryStructures = sqliteTable('salary_structures', {
  id: text('id').primaryKey(),
  organisationId: text('organisation_id').notNull().references(() => organisations.id),
  name: text('name').notNull(),
  basicPercentage: real('basic_percentage').notNull().default(40.0),
  hraPercentage: real('hra_percentage').notNull().default(40.0),
  daPercentage: real('da_percentage').notNull().default(10.0),
  specialAllowanceFixedPaise: integer('special_allowance_fixed_paise').notNull().default(0),
  createdAt: text('created_at').notNull(),
});

export const employeeSalaryAssignments = sqliteTable('employee_salary_assignments', {
  id: text('id').primaryKey(),
  organisationId: text('organisation_id').notNull().references(() => organisations.id),
  membershipId: text('membership_id').notNull().references(() => organisationMemberships.id),
  structureId: text('structure_id').references(() => salaryStructures.id),
  ctcMonthlyPaise: integer('ctc_monthly_paise').notNull(),
  consultationFeePerOpdPaise: integer('consultation_fee_per_opd_paise').default(0),
  procedureFeeSharePercentage: real('procedure_fee_share_percentage').default(0.0),
  effectiveFrom: text('effective_from').notNull(),
  isActive: integer('is_active').notNull().default(1),
});

export const payrollRuns = sqliteTable('payroll_runs', {
  id: text('id').primaryKey(),
  organisationId: text('organisation_id').notNull().references(() => organisations.id),
  payrollMonth: text('payroll_month').notNull(), // YYYY-MM
  totalEmployees: integer('total_employees').notNull(),
  totalGrossPaise: integer('total_gross_paise').notNull(),
  totalDeductionsPaise: integer('total_deductions_paise').notNull(),
  totalNetPaise: integer('total_net_paise').notNull(),
  status: text('status').notNull().default('draft'),
  approvedBy: text('approved_by').references(() => persons.id),
  approvedAt: text('approved_at'),
  createdAt: text('created_at').notNull(),
});

export const payrollEmployeeRecords = sqliteTable('payroll_employee_records', {
  id: text('id').primaryKey(),
  payrollRunId: text('payroll_run_id').notNull().references(() => payrollRuns.id),
  membershipId: text('membership_id').notNull().references(() => organisationMemberships.id),
  grossEarningsPaise: integer('gross_earnings_paise').notNull(),
  basicPaise: integer('basic_paise').notNull(),
  hraPaise: integer('hra_paise').notNull(),
  daPaise: integer('da_paise').notNull(),
  specialAllowancePaise: integer('special_allowance_paise').notNull(),
  nightShiftAllowancePaise: integer('night_shift_allowance_paise').notNull().default(0),
  overtimePaise: integer('overtime_paise').notNull().default(0),
  totalDeductionsPaise: integer('total_deductions_paise').notNull(),
  epfEmployeePaise: integer('epf_employee_paise').notNull().default(0),
  epfEmployerPaise: integer('epf_employer_paise').notNull().default(0),
  esiEmployeePaise: integer('esi_employee_paise').notNull().default(0),
  esiEmployerPaise: integer('esi_employer_paise').notNull().default(0),
  ptPaise: integer('pt_paise').notNull().default(0),
  tdsPaise: integer('tds_paise').notNull().default(0),
  netPayablePaise: integer('net_payable_paise').notNull(),
  calculationBreakdownJson: text('calculation_breakdown_json').notNull(),
});

// 6. Medical Camps
export const medicalCamps = sqliteTable('medical_camps', {
  id: text('id').primaryKey(),
  organisationId: text('organisation_id').notNull().references(() => organisations.id),
  title: text('title').notNull(),
  venueName: text('venue_name').notNull(),
  address: text('address').notNull(),
  latitude: real('latitude').notNull(),
  longitude: real('longitude').notNull(),
  campDate: text('camp_date').notNull(),
  startTime: text('start_time').notNull(),
  endTime: text('end_time').notNull(),
  isPublic: integer('is_public').notNull().default(1),
  status: text('status').notNull().default('published'),
  createdAt: text('created_at').notNull(),
});

export const campSlots = sqliteTable('camp_slots', {
  id: text('id').primaryKey(),
  campId: text('camp_id').notNull().references(() => medicalCamps.id),
  slotTime: text('slot_time').notNull(),
  maxCapacity: integer('max_capacity').notNull().default(50),
  bookedCount: integer('booked_count').notNull().default(0),
});

export const campRegistrations = sqliteTable('camp_registrations', {
  id: text('id').primaryKey(),
  campId: text('camp_id').notNull().references(() => medicalCamps.id),
  slotId: text('slot_id').notNull().references(() => campSlots.id),
  patientName: text('patient_name').notNull(),
  patientPhone: text('patient_phone').notNull(),
  age: integer('age').notNull(),
  gender: text('gender').notNull(),
  tokenNumber: text('token_number').notNull(),
  status: text('status').notNull().default('registered'),
  registeredAt: text('registered_at').notNull(),
});

// 7. Immutable Operational Audit Logs
export const auditLogs = sqliteTable('audit_logs', {
  id: text('id').primaryKey(),
  organisationId: text('organisation_id').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull(),
  action: text('action').notNull(),
  oldValues: text('old_values'),
  newValues: text('new_values'),
  reason: text('reason'),
  performedBy: text('performed_by').notNull(),
  ipAddress: text('ip_address'),
  createdAt: text('created_at').notNull(),
});

// 8. Internal Chat & Real-Time Messaging
export const messagingPolicies = sqliteTable('messaging_policies', {
  id: text('id').primaryKey(),
  organisationId: text('organisation_id').notNull(), // 'GLOBAL' or org id
  messagingEnabled: integer('messaging_enabled').notNull().default(1),
  crossOrgEnabled: integer('cross_org_enabled').notNull().default(0),
  allowGroupCreation: integer('allow_group_creation').notNull().default(1),
  autoGrantNewStaff: integer('auto_grant_new_staff').notNull().default(0),
  allowedCrossOrgIdsJson: text('allowed_cross_org_ids_json').notNull().default('[]'),
  editWindowSeconds: integer('edit_window_seconds').notNull().default(900),
  retentionDays: integer('retention_days').notNull().default(365),
  attachmentRetentionDays: integer('attachment_retention_days').notNull().default(180),
  maxAttachmentSizeBytes: integer('max_attachment_size_bytes').notNull().default(10485760),
  allowedMimeTypesJson: text('allowed_mime_types_json').notNull(),
  rateLimitPerMinute: integer('rate_limit_per_minute').notNull().default(30),
  updatedBy: text('updated_by').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const messagingEntitlements = sqliteTable('messaging_entitlements', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  organisationId: text('organisation_id').notNull().references(() => organisations.id),
  status: text('status').notNull().default('enabled'), // enabled | disabled | revoked
  canCreateGroups: integer('can_create_groups').notNull().default(1),
  canSendAttachments: integer('can_send_attachments').notNull().default(1),
  canMessageCrossOrg: integer('can_message_cross_org').notNull().default(0),
  grantedBy: text('granted_by').notNull(),
  revokedBy: text('revoked_by'),
  revokedAt: text('revoked_at'),
  expiresAt: text('expires_at'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const messagingAccessGrants = sqliteTable('messaging_access_grants', {
  id: text('id').primaryKey(),
  organisationId: text('organisation_id').notNull().references(() => organisations.id),
  granteeUserId: text('grantee_user_id').notNull().references(() => users.id),
  targetUserId: text('target_user_id'),
  grantType: text('grant_type').notNull(), // external_user | cross_org | direct_pair
  scope: text('scope').notNull().default('organisation'), // organisation | centre | department | cross_org | direct
  centreId: text('centre_id'),
  departmentId: text('department_id'),
  status: text('status').notNull().default('active'), // active | revoked | expired
  grantedBy: text('granted_by').notNull(),
  revokedBy: text('revoked_by'),
  revokedAt: text('revoked_at'),
  reason: text('reason'),
  expiresAt: text('expires_at'),
  createdAt: text('created_at').notNull(),
});

export const conversations = sqliteTable('conversations', {
  id: text('id').primaryKey(),
  organisationId: text('organisation_id').notNull(),
  type: text('type').notNull(), // direct | group
  scopeType: text('scope_type').notNull().default('organisation'),
  scopeId: text('scope_id'),
  name: text('name'),
  description: text('description'),
  directKey: text('direct_key'),
  permissionsJson: text('permissions_json').notNull(),
  isCrossOrg: integer('is_cross_org').notNull().default(0),
  isArchived: integer('is_archived').notNull().default(0),
  createdBy: text('created_by').notNull(),
  lastMessageAt: text('last_message_at'),
  lastMessagePreview: text('last_message_preview'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const conversationMembers = sqliteTable('conversation_members', {
  id: text('id').primaryKey(),
  conversationId: text('conversation_id').notNull().references(() => conversations.id),
  userId: text('user_id').notNull().references(() => users.id),
  organisationId: text('organisation_id'),
  role: text('role').notNull().default('member'), // admin | member
  isMuted: integer('is_muted').notNull().default(0),
  lastReadSeq: integer('last_read_seq').notNull().default(0),
  joinedAt: text('joined_at').notNull(),
  addedBy: text('added_by').notNull(),
  leftAt: text('left_at'),
  removedBy: text('removed_by'),
});

export const messages = sqliteTable('messages', {
  id: text('id').primaryKey(),
  seq: integer('seq').notNull(),
  conversationId: text('conversation_id').notNull().references(() => conversations.id),
  organisationId: text('organisation_id').notNull(),
  senderUserId: text('sender_user_id').notNull().references(() => users.id),
  body: text('body').notNull(),
  replyToMessageId: text('reply_to_message_id'),
  idempotencyKey: text('idempotency_key'),
  editedAt: text('edited_at'),
  isRetracted: integer('is_retracted').notNull().default(0),
  retractedAt: text('retracted_at'),
  retractedBy: text('retracted_by'),
  createdAt: text('created_at').notNull(),
});

export const messageReceipts = sqliteTable('message_receipts', {
  id: text('id').primaryKey(),
  messageId: text('message_id').notNull().references(() => messages.id),
  conversationId: text('conversation_id').notNull().references(() => conversations.id),
  userId: text('user_id').notNull().references(() => users.id),
  deliveredAt: text('delivered_at'),
  readAt: text('read_at'),
});

export const messageReactions = sqliteTable('message_reactions', {
  id: text('id').primaryKey(),
  messageId: text('message_id').notNull().references(() => messages.id),
  conversationId: text('conversation_id').notNull().references(() => conversations.id),
  userId: text('user_id').notNull().references(() => users.id),
  emoji: text('emoji').notNull(),
  createdAt: text('created_at').notNull(),
});

export const messageAttachments = sqliteTable('message_attachments', {
  id: text('id').primaryKey(),
  messageId: text('message_id').notNull().references(() => messages.id),
  conversationId: text('conversation_id').notNull().references(() => conversations.id),
  organisationId: text('organisation_id').notNull(),
  uploadedBy: text('uploaded_by').notNull().references(() => users.id),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  contentBase64: text('content_base64').notNull(),
  scanStatus: text('scan_status').notNull().default('clean'),
  scanDetails: text('scan_details'),
  retentionExpiresAt: text('retention_expires_at').notNull(),
  createdAt: text('created_at').notNull(),
});

export const groupMembershipHistory = sqliteTable('group_membership_history', {
  id: text('id').primaryKey(),
  conversationId: text('conversation_id').notNull().references(() => conversations.id),
  targetUserId: text('target_user_id').notNull(),
  action: text('action').notNull(),
  actorUserId: text('actor_user_id').notNull(),
  details: text('details'),
  createdAt: text('created_at').notNull(),
});

export const messagingNotifications = sqliteTable('messaging_notifications', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  organisationId: text('organisation_id').notNull(),
  conversationId: text('conversation_id').notNull(),
  messageId: text('message_id'),
  title: text('title').notNull(),
  previewMasked: integer('preview_masked').notNull().default(1),
  bodyPreview: text('body_preview'),
  channel: text('channel').notNull().default('in_app'),
  isRead: integer('is_read').notNull().default(0),
  createdAt: text('created_at').notNull(),
});

export const messagingAuditEvents = sqliteTable('messaging_audit_events', {
  id: text('id').primaryKey(),
  organisationId: text('organisation_id').notNull(),
  actorUserId: text('actor_user_id').notNull(),
  targetUserId: text('target_user_id'),
  conversationId: text('conversation_id'),
  eventType: text('event_type').notNull(),
  summary: text('summary').notNull(),
  metadataJson: text('metadata_json'),
  createdAt: text('created_at').notNull(),
});

export const userMessagingPreferences = sqliteTable('user_messaging_preferences', {
  userId: text('user_id').primaryKey().references(() => users.id),
  showOnlineStatus: integer('show_online_status').notNull().default(1),
  showLastSeen: integer('show_last_seen').notNull().default(1),
  readReceiptsEnabled: integer('read_receipts_enabled').notNull().default(1),
  inAppNotifications: integer('in_app_notifications').notNull().default(1),
  webPushEnabled: integer('web_push_enabled').notNull().default(1),
  androidPushEnabled: integer('android_push_enabled').notNull().default(1),
  iosPushEnabled: integer('ios_push_enabled').notNull().default(1),
  hideLockScreenPreview: integer('hide_lock_screen_preview').notNull().default(1),
  muteAll: integer('mute_all').notNull().default(0),
  updatedAt: text('updated_at').notNull(),
});

// 9. Missed Attendance Regularisation & Overtime Management
export const attendanceRegularisationPolicies = sqliteTable('attendance_regularisation_policies', {
  id: text('id').primaryKey(),
  organisationId: text('organisation_id').notNull().references(() => organisations.id),
  approvalMode: text('approval_mode').notNull().default('multi'), // single | multi
  approvalStagesJson: text('approval_stages_json').notNull(), // JSON array of ApproverRoleType
  updatePayrollOnApproval: integer('update_payroll_on_approval').notNull().default(1),
  effectiveFrom: text('effective_from').notNull(),
  effectiveTo: text('effective_to'),
  isActive: integer('is_active').notNull().default(1),
  updatedBy: text('updated_by').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const attendanceRegularisationRequests = sqliteTable('attendance_regularisation_requests', {
  id: text('id').primaryKey(),
  organisationId: text('organisation_id').notNull().references(() => organisations.id),
  centreId: text('centre_id'),
  departmentId: text('department_id'),
  membershipId: text('membership_id').notNull().references(() => organisationMemberships.id),
  attendanceDate: text('attendance_date').notNull(),
  missedEvent: text('missed_event').notNull(), // check_in | check_out | both
  requestedCheckInAt: text('requested_check_in_at'),
  requestedCheckOutAt: text('requested_check_out_at'),
  reason: text('reason').notNull(),
  approverMessage: text('approver_message'),
  attachmentName: text('attachment_name'),
  attachmentMimeType: text('attachment_mime_type'),
  attachmentDataUrl: text('attachment_data_url'),
  status: text('status').notNull().default('submitted'), // draft | submitted | under_review | clarification_required | approved | rejected | cancelled
  currentStageIndex: integer('current_stage_index').notNull().default(0),
  approvalStepsJson: text('approval_steps_json').notNull().default('[]'),
  historyJson: text('history_json').notNull().default('[]'),
  rejectionReason: text('rejection_reason'),
  clarificationNote: text('clarification_note'),
  approvedBy: text('approved_by'),
  approvedByName: text('approved_by_name'),
  approvedAt: text('approved_at'),
  correctionEventIdsJson: text('correction_event_ids_json').notNull().default('[]'),
  initiatedByAdmin: integer('initiated_by_admin').notNull().default(0),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const attendanceDailySummaries = sqliteTable('attendance_daily_summaries', {
  id: text('id').primaryKey(),
  organisationId: text('organisation_id').notNull().references(() => organisations.id),
  membershipId: text('membership_id').notNull().references(() => organisationMemberships.id),
  centreId: text('centre_id'),
  departmentId: text('department_id'),
  date: text('date').notNull(),
  status: text('status').notNull().default('present'), // present | partial | absent | on_leave | regularized | holiday | weekly_off
  checkInAt: text('check_in_at'),
  checkOutAt: text('check_out_at'),
  totalWorkedMinutes: integer('total_worked_minutes').notNull().default(0),
  isRegularized: integer('is_regularized').notNull().default(0),
  regularisationRequestId: text('regularisation_request_id'),
  payrollPayableDayValue: real('payroll_payable_day_value').notNull().default(1),
  updatedAt: text('updated_at').notNull(),
});

export const overtimePolicies = sqliteTable('overtime_policies', {
  id: text('id').primaryKey(),
  organisationId: text('organisation_id').notNull().references(() => organisations.id),
  name: text('name').notNull(),
  effectiveFrom: text('effective_from').notNull(),
  effectiveTo: text('effective_to'),
  isActive: integer('is_active').notNull().default(1),
  minDurationMinutes: integer('min_duration_minutes').notNull().default(30),
  roundingIntervalMinutes: integer('rounding_interval_minutes').notNull().default(15),
  roundingMode: text('rounding_mode').notNull().default('nearest'), // nearest | down | up
  weekdayRatePaise: integer('weekday_rate_paise').notNull(),
  weeklyOffRatePaise: integer('weekly_off_rate_paise').notNull(),
  holidayRatePaise: integer('holiday_rate_paise').notNull(),
  departmentOverridesJson: text('department_overrides_json').notNull().default('[]'),
  categoryOverridesJson: text('category_overrides_json').notNull().default('[]'),
  approvalMode: text('approval_mode').notNull().default('multi'), // single | multi
  approvalStagesJson: text('approval_stages_json').notNull(),
  requireEvidence: integer('require_evidence').notNull().default(0),
  monthlyMaxHours: real('monthly_max_hours').notNull().default(48),
  createdBy: text('created_by').notNull(),
  updatedBy: text('updated_by').notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const overtimeRequests = sqliteTable('overtime_requests', {
  id: text('id').primaryKey(),
  organisationId: text('organisation_id').notNull().references(() => organisations.id),
  centreId: text('centre_id'),
  departmentId: text('department_id'),
  staffCategoryId: text('staff_category_id'),
  staffCategory: text('staff_category'),
  membershipId: text('membership_id').notNull().references(() => organisationMemberships.id),
  date: text('date').notNull(),
  payrollMonth: text('payroll_month').notNull(),
  dayType: text('day_type').notNull().default('weekday'), // weekday | weekly_off | holiday
  shiftId: text('shift_id'),
  shiftName: text('shift_name'),
  assignedShiftEnd: text('assigned_shift_end'),
  actualStartAt: text('actual_start_at').notNull(),
  actualEndAt: text('actual_end_at').notNull(),
  approvedBreakMinutes: integer('approved_break_minutes').notNull().default(0),
  autoCalculatedHours: real('auto_calculated_hours').notNull().default(0),
  requestedHours: real('requested_hours').notNull(),
  approvedHours: real('approved_hours'),
  adjustmentReason: text('adjustment_reason'),
  policyId: text('policy_id').notNull().references(() => overtimePolicies.id),
  ratePaisePerHour: integer('rate_paise_per_hour').notNull(),
  payablePaise: integer('payable_paise').notNull().default(0),
  reason: text('reason').notNull(),
  evidenceName: text('evidence_name'),
  evidenceMimeType: text('evidence_mime_type'),
  evidenceDataUrl: text('evidence_data_url'),
  status: text('status').notNull().default('submitted'), // draft | submitted | under_review | approved | rejected | cancelled | paid
  currentStageIndex: integer('current_stage_index').notNull().default(0),
  approvalStepsJson: text('approval_steps_json').notNull().default('[]'),
  historyJson: text('history_json').notNull().default('[]'),
  rejectionReason: text('rejection_reason'),
  clarificationNote: text('clarification_note'),
  approvalReference: text('approval_reference'),
  approvedBy: text('approved_by'),
  approvedByName: text('approved_by_name'),
  approvedAt: text('approved_at'),
  payrollRunId: text('payroll_run_id'),
  supplementaryAdjustmentId: text('supplementary_adjustment_id'),
  paidAt: text('paid_at'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const supplementaryPayrollAdjustments = sqliteTable('supplementary_payroll_adjustments', {
  id: text('id').primaryKey(),
  organisationId: text('organisation_id').notNull().references(() => organisations.id),
  membershipId: text('membership_id').notNull().references(() => organisationMemberships.id),
  payrollMonth: text('payroll_month').notNull(),
  releasedPayrollRunId: text('released_payroll_run_id').notNull(),
  overtimeRequestId: text('overtime_request_id').notNull().references(() => overtimeRequests.id),
  overtimeHours: real('overtime_hours').notNull(),
  ratePaisePerHour: integer('rate_paise_per_hour').notNull(),
  amountPaise: integer('amount_paise').notNull(),
  reason: text('reason').notNull(),
  status: text('status').notNull().default('pending'), // pending | approved | paid
  approvedBy: text('approved_by'),
  approvedAt: text('approved_at'),
  settledInPayrollRunId: text('settled_in_payroll_run_id'),
  paidAt: text('paid_at'),
  createdAt: text('created_at').notNull(),
});

// 10. Database-Driven Super Admin Control Plane Tables
export const userInvitations = sqliteTable('user_invitations', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  email: text('email').notNull(),
  fullName: text('full_name').notNull(),
  organisationId: text('organisation_id').references(() => organisations.id),
  intendedRole: text('intended_role').notNull(),
  token: text('token').notNull(),
  status: text('status').notNull().default('pending'), // pending | accepted | expired | revoked
  invitedBy: text('invited_by').notNull(),
  expiresAt: text('expires_at').notNull(),
  lastSentAt: text('last_sent_at').notNull(),
  acceptedAt: text('accepted_at'),
  createdAt: text('created_at').notNull(),
});

export const userDevices = sqliteTable('user_devices', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  deviceName: text('device_name').notNull(),
  platform: text('platform').notNull(),
  ipAddress: text('ip_address'),
  status: text('status').notNull().default('active'), // active | revoked
  lastActiveAt: text('last_active_at').notNull(),
  revokedAt: text('revoked_at'),
  createdAt: text('created_at').notNull(),
});

export const loginHistory = sqliteTable('login_history', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  email: text('email').notNull(),
  outcome: text('outcome').notNull(), // success | denied_suspended | denied_locked | denied_revoked | invalid_credentials
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  createdAt: text('created_at').notNull(),
});

export const userPermissionGrants = sqliteTable('user_permission_grants', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  organisationId: text('organisation_id').references(() => organisations.id),
  permissionCode: text('permission_code').notNull(),
  grantedBy: text('granted_by').notNull(),
  reason: text('reason'),
  isActive: integer('is_active').notNull().default(1),
  createdAt: text('created_at').notNull(),
});

export const membershipHistory = sqliteTable('membership_history', {
  id: text('id').primaryKey(),
  membershipId: text('membership_id').notNull(),
  organisationId: text('organisation_id').notNull(),
  personId: text('person_id').notNull(),
  action: text('action').notNull(),
  actorId: text('actor_id').notNull(),
  details: text('details'),
  reason: text('reason'),
  createdAt: text('created_at').notNull(),
});

export const rolePermissionHistory = sqliteTable('role_permission_history', {
  id: text('id').primaryKey(),
  roleId: text('role_id').notNull(),
  roleName: text('role_name').notNull(),
  action: text('action').notNull(),
  actorId: text('actor_id').notNull(),
  previousPermissionsJson: text('previous_permissions_json'),
  newPermissionsJson: text('new_permissions_json'),
  reason: text('reason'),
  createdAt: text('created_at').notNull(),
});

export const platformEvents = sqliteTable('platform_events', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  category: text('category').notNull(), // platform_announcement | organisation_event | staff_meeting | training_session | workshop | internal_activity | medical_camp
  status: text('status').notNull().default('draft'), // draft | scheduled | published | completed | cancelled | archived
  organisationIdsJson: text('organisation_ids_json').notNull().default('[]'),
  audienceType: text('audience_type').notNull().default('all'),
  audienceRefsJson: text('audience_refs_json').notNull().default('[]'),
  linkedCampId: text('linked_camp_id'),
  venue: text('venue').notNull(),
  startAt: text('start_at').notNull(),
  endAt: text('end_at').notNull(),
  maxParticipants: integer('max_participants').default(100),
  createdBy: text('created_by').notNull(),
  updatedBy: text('updated_by').notNull(),
  publishedAt: text('published_at'),
  cancelledReason: text('cancelled_reason'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const eventParticipants = sqliteTable('event_participants', {
  id: text('id').primaryKey(),
  eventId: text('event_id').notNull().references(() => platformEvents.id),
  userId: text('user_id'),
  membershipId: text('membership_id'),
  organisationId: text('organisation_id'),
  participantName: text('participant_name').notNull(),
  participantEmail: text('participant_email'),
  rsvpStatus: text('rsvp_status').notNull().default('registered'), // invited | registered | attended | absent | cancelled
  attendedAt: text('attended_at'),
  addedBy: text('added_by').notNull(),
  createdAt: text('created_at').notNull(),
});

export const organisationModules = sqliteTable('organisation_modules', {
  id: text('id').primaryKey(),
  organisationId: text('organisation_id').notNull().references(() => organisations.id),
  moduleKey: text('module_key').notNull(),
  moduleName: text('module_name').notNull(),
  isEnabled: integer('is_enabled').notNull().default(1),
  settingsJson: text('settings_json').notNull().default('{}'),
  updatedBy: text('updated_by').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const platformSettings = sqliteTable('platform_settings', {
  id: text('id').primaryKey(),
  version: integer('version').notNull().default(1),
  settingsJson: text('settings_json').notNull(),
  updatedBy: text('updated_by').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const platformSettingsHistory = sqliteTable('platform_settings_history', {
  id: text('id').primaryKey(),
  version: integer('version').notNull(),
  settingsJson: text('settings_json').notNull(),
  reason: text('reason'),
  updatedBy: text('updated_by').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const securityEvents = sqliteTable('security_events', {
  id: text('id').primaryKey(),
  eventType: text('event_type').notNull(),
  severity: text('severity').notNull().default('info'), // info | warning | critical
  userId: text('user_id'),
  organisationId: text('organisation_id'),
  summary: text('summary').notNull(),
  metadataJson: text('metadata_json'),
  createdAt: text('created_at').notNull(),
});

export const platformAnnouncements = sqliteTable('platform_announcements', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  severity: text('severity').notNull().default('info'),
  targetOrganisationIdsJson: text('target_organisation_ids_json').notNull().default('["ALL"]'),
  status: text('status').notNull().default('published'), // draft | published | archived
  publishedBy: text('published_by').notNull(),
  publishedAt: text('published_at'),
  createdAt: text('created_at').notNull(),
});

// 9. Mobile Device & SIM Binding for Attendance
export const organisationAttendanceChannelPolicies = sqliteTable('organisation_attendance_channel_policies', {
  organisationId: text('organisation_id').primaryKey().references(() => organisations.id),
  defaultChannelPolicy: text('default_channel_policy').notNull().default('mobile_and_web'), // app_only | web_allowed | mobile_and_web | attendance_disabled
  maxDevicesPerEmployee: integer('max_devices_per_employee').notNull().default(2),
  requireAdminApprovalOnReregistration: integer('require_admin_approval_on_reregistration').notNull().default(1),
  otpTtlSeconds: integer('otp_ttl_seconds').notNull().default(300),
  credentialTtlSeconds: integer('credential_ttl_seconds').notNull().default(120),
  retentionDays: integer('retention_days').notNull().default(365),
  securityRecipientRolesJson: text('security_recipient_roles_json').notNull().default('["Organisation Admin","HR Manager"]'),
  updatedBy: text('updated_by').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const membershipAttendancePolicies = sqliteTable('membership_attendance_policies', {
  id: text('id').primaryKey(),
  organisationId: text('organisation_id').notNull().references(() => organisations.id),
  membershipId: text('membership_id').notNull().references(() => organisationMemberships.id),
  channelPolicy: text('channel_policy').notNull(), // app_only | web_allowed | mobile_and_web | attendance_disabled
  reason: text('reason'),
  updatedBy: text('updated_by').notNull(),
  updatedAt: text('updated_at').notNull(),
  createdAt: text('created_at').notNull(),
});

export const attendanceDeviceRegistrations = sqliteTable('attendance_device_registrations', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  personId: text('person_id').notNull().references(() => persons.id),
  organisationId: text('organisation_id').notNull().references(() => organisations.id),
  membershipId: text('membership_id').notNull().references(() => organisationMemberships.id),
  installationId: text('installation_id').notNull(),
  platform: text('platform').notNull(), // android | ios
  deviceModel: text('device_model').notNull(),
  osVersion: text('os_version').notNull(),
  appVersion: text('app_version').notNull(),
  deviceName: text('device_name'),
  verifiedMobileMasked: text('verified_mobile_masked').notNull(),
  verifiedMobileHash: text('verified_mobile_hash').notNull(),
  publicKeyPemOrJwk: text('public_key_pem_or_jwk').notNull(),
  publicKeyFingerprint: text('public_key_fingerprint').notNull(),
  keyVersion: integer('key_version').notNull().default(1),
  keyStorageMechanism: text('key_storage_mechanism').notNull(), // android_keystore | apple_secure_enclave | apple_keychain
  attestationProvider: text('attestation_provider').notNull(), // google_play_integrity | apple_app_attest | apple_device_check
  attestationStatus: text('attestation_status').notNull().default('verified'), // verified | failed | pending
  attestationResultEncrypted: text('attestation_result_encrypted').notNull(),
  simContinuityEncrypted: text('sim_continuity_encrypted').notNull(),
  simSignalAvailability: text('sim_signal_availability').notNull(), // supported | unavailable_os_restricted | no_sim
  isDualSimDevice: integer('is_dual_sim_device').notNull().default(0),
  isEsimPresent: integer('is_esim_present').notNull().default(0),
  simStatus: text('sim_status').notNull(), // Verified | Verification Required | SIM Change Detected | SIM Removed / Unavailable | Device Integrity Failed | Re-registration Pending | Suspended | Revoked
  registrationStatus: text('registration_status').notNull(), // active | verification_required | reregistration_pending | suspended | revoked
  failedVerificationAttempts: integer('failed_verification_attempts').notNull().default(0),
  registeredAt: text('registered_at').notNull(),
  lastSeenAt: text('last_seen_at').notNull(),
  lastVerifiedAt: text('last_verified_at'),
  revokedAt: text('revoked_at'),
  revokedBy: text('revoked_by'),
  revocationReason: text('revocation_reason'),
  suspendedAt: text('suspended_at'),
  suspendedBy: text('suspended_by'),
  suspensionReason: text('suspension_reason'),
});

export const deviceKeyVersions = sqliteTable('device_key_versions', {
  id: text('id').primaryKey(),
  deviceId: text('device_id').notNull().references(() => attendanceDeviceRegistrations.id),
  keyVersion: integer('key_version').notNull(),
  publicKeyFingerprint: text('public_key_fingerprint').notNull(),
  storageMechanism: text('storage_mechanism').notNull(),
  status: text('status').notNull().default('active'), // active | rotated | revoked
  createdAt: text('created_at').notNull(),
  revokedAt: text('revoked_at'),
});

export const deviceAttestationResults = sqliteTable('device_attestation_results', {
  id: text('id').primaryKey(),
  deviceId: text('device_id').notNull().references(() => attendanceDeviceRegistrations.id),
  provider: text('provider').notNull(),
  nonce: text('nonce').notNull(),
  verdict: text('verdict').notNull(), // passed | failed
  integrityScore: text('integrity_score'),
  detailsEncrypted: text('details_encrypted').notNull(),
  verifiedAt: text('verified_at').notNull(),
});

export const simIntegrityEvents = sqliteTable('sim_integrity_events', {
  id: text('id').primaryKey(),
  deviceId: text('device_id').notNull().references(() => attendanceDeviceRegistrations.id),
  userId: text('user_id').notNull(),
  organisationId: text('organisation_id').notNull(),
  membershipId: text('membership_id').notNull(),
  eventType: text('event_type').notNull(),
  previousStatus: text('previous_status').notNull(),
  newStatus: text('new_status').notNull(),
  signalAvailability: text('signal_availability').notNull(),
  carrierSummary: text('carrier_summary'),
  dualSimSwitchOnly: integer('dual_sim_switch_only').notNull().default(0),
  reportedBy: text('reported_by').notNull(),
  detailsEncrypted: text('details_encrypted').notNull(),
  createdAt: text('created_at').notNull(),
});

export const deviceReregistrationRequests = sqliteTable('device_reregistration_requests', {
  id: text('id').primaryKey(),
  deviceId: text('device_id').notNull().references(() => attendanceDeviceRegistrations.id),
  userId: text('user_id').notNull(),
  organisationId: text('organisation_id').notNull(),
  membershipId: text('membership_id').notNull(),
  reason: text('reason').notNull(),
  triggerEventId: text('trigger_event_id'),
  otpVerifiedAt: text('otp_verified_at').notNull(),
  attestationVerifiedAt: text('attestation_verified_at').notNull(),
  newPublicKeyFingerprint: text('new_public_key_fingerprint').notNull(),
  newSimContinuityEncrypted: text('new_sim_continuity_encrypted').notNull(),
  status: text('status').notNull().default('pending_admin_approval'), // pending_admin_approval | approved | rejected
  reviewedBy: text('reviewed_by'),
  reviewReason: text('review_reason'),
  reviewedAt: text('reviewed_at'),
  createdAt: text('created_at').notNull(),
});

export const attendanceSecurityNotifications = sqliteTable('attendance_security_notifications', {
  id: text('id').primaryKey(),
  organisationId: text('organisation_id').notNull(),
  recipientUserId: text('recipient_user_id'),
  recipientRole: text('recipient_role'),
  employeeMembershipId: text('employee_membership_id').notNull(),
  employeeName: text('employee_name').notNull(),
  deviceId: text('device_id'),
  eventType: text('event_type').notNull(),
  summary: text('summary').notNull(),
  requiredAction: text('required_action').notNull(),
  isRead: integer('is_read').notNull().default(0),
  createdAt: text('created_at').notNull(),
});

// 14. Doctor Cabins & Assignments
export const cabins = sqliteTable('cabins', {
  id: text('id').primaryKey(),
  organisationId: text('organisation_id').notNull().references(() => organisations.id),
  centreId: text('centre_id').references(() => centres.id),
  departmentId: text('department_id').references(() => departments.id),
  cabinNumber: text('cabin_number').notNull(),
  displayName: text('display_name').notNull(),
  name: text('name').notNull(),
  cabinType: text('cabin_type').notNull().default('Consultation'),
  assignedDoctorMembershipId: text('assigned_doctor_membership_id').references(() => organisationMemberships.id),
  assignedDoctorName: text('assigned_doctor_name'),
  allowShared: integer('allow_shared').notNull().default(0),
  status: text('status').notNull().default('available'), // available | occupied | unavailable | maintenance
  notes: text('notes'),
  updatedBy: text('updated_by'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});
