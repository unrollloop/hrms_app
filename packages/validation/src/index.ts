import { z } from 'zod';

// Auth Schemas
export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

export const switchOrgSchema = z.object({
  organisationId: z.string().uuid(),
});

// Organisation & Centre Schemas
export const createOrganisationSchema = z.object({
  name: z.string().min(2),
  code: z.string().min(2).max(20).regex(/^[A-Z0-9_-]+$/, 'Code must be uppercase alphanumeric'),
  logoUrl: z.string().url().optional(),
});

export const createCentreSchema = z.object({
  name: z.string().min(2),
  code: z.string().min(2).max(20),
  address: z.string().min(5),
  city: z.string().min(2),
  state: z.string().min(2),
  pincode: z.string().regex(/^\d{6}$/, 'Must be a 6-digit Indian PIN code'),
});

export const createDepartmentSchema = z.object({
  centreId: z.string().uuid().optional(),
  name: z.string().min(2),
  code: z.string().min(2),
  isClinical: z.boolean().default(true),
});

// Staff Registration Schema
export const createStaffSchema = z.object({
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  email: z.string().email(),
  phone: z.string().regex(/^\+?[0-9]{10,14}$/, 'Valid phone number required'),
  staffCode: z.string().min(1),
  primaryCentreId: z.string().uuid().optional(),
  employmentType: z.enum([
    'permanent',
    'probationary',
    'visiting_consultant',
    'locum',
    'contract',
    'part_time',
    'per_day',
    'per_shift',
    'hourly',
    'commission',
  ]),
  designation: z.string().min(2),
  departmentId: z.string().uuid(),
  joinedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  roleIds: z.array(z.string().uuid()).min(1),
});

// Duty Roster & Shifts Schemas
export const createShiftSchema = z.object({
  name: z.string().min(2),
  code: z.string().min(1),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'HH:mm format required'),
  endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'HH:mm format required'),
  isOvernight: z.boolean().default(false),
  breakDurationMinutes: z.number().int().min(0).default(30),
  colorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#3b82f6'),
});

export const createRosterAssignmentSchema = z.object({
  rosterId: z.string().uuid(),
  membershipId: z.string().uuid(),
  shiftId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  notes: z.string().optional(),
});

// Geofence & Attendance Schemas
export const createGeofenceSchema = z.object({
  centreId: z.string().uuid(),
  name: z.string().min(2),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  radiusMeters: z.number().positive().max(10000), // Max 10km
  toleranceMeters: z.number().min(0).max(100).default(20),
  maxAccuracyThreshold: z.number().positive().max(200).default(50),
  selfieRequired: z.boolean().default(true),
});

export const attendanceCheckInSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracy: z.number().min(0),
  clientTimestamp: z.string(),
  selfieBase64: z.string().optional(),
  shiftAssignmentId: z.string().uuid().optional(),
});

export const attendanceCorrectionSchema = z.object({
  attendanceEventId: z.string().uuid(),
  newStatus: z.enum(['verified', 'exception_approved', 'rejected_outside']),
  reason: z.string().min(5, 'A clear operational reason is required for attendance correction'),
});

// Doctor Availability Schemas
export const updateDoctorStatusSchema = z.object({
  targetDoctorMembershipId: z.string().uuid().optional(), // If delegate updating for doctor
  status: z.enum([
    'available_cabin',
    'in_opd',
    'in_consultation',
    'in_ot',
    'emergency',
    'temporarily_unavailable',
    'off_duty',
    'on_leave',
  ]),
  cabinNumber: z.string().optional(),
  nextAvailableAt: z.string().optional(),
  reason: z.string().optional(),
});

export const createDoctorDelegationSchema = z.object({
  delegateMembershipId: z.string().uuid(),
  allowedStatuses: z.array(
    z.enum([
      'available_cabin',
      'in_opd',
      'in_consultation',
      'in_ot',
      'emergency',
      'temporarily_unavailable',
      'off_duty',
      'on_leave',
    ])
  ).min(1),
  startsAt: z.string(),
  expiresAt: z.string(),
});

// Payroll Schemas
export const processPayrollSchema = z.object({
  payrollMonth: z.string().regex(/^\d{4}-\d{2}$/, 'Format YYYY-MM required'),
});

export const approvePayrollSchema = z.object({
  payrollRunId: z.string().uuid(),
  notes: z.string().optional(),
});

// Medical Camp Schemas
export const createMedicalCampSchema = z.object({
  title: z.string().min(3),
  venueName: z.string().min(2),
  address: z.string().min(5),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  campDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  isPublic: z.boolean().default(true),
});

export const E164_PHONE_REGEX = /^\+[1-9]\d{7,14}$/;

/**
 * Validates and normalizes an incoming phone number into canonical E.164 format (e.g. +919876543210).
 * Rejects missing country codes ('+') or malformed inputs cleanly.
 */
export function normalizePhoneToE164(rawPhone: unknown): string {
  if (typeof rawPhone !== 'string') {
    throw new Error('Phone number must be a string in E.164 format with country code (e.g., +919876543210)');
  }
  const trimmed = rawPhone.trim();
  if (!trimmed.startsWith('+')) {
    throw new Error('Phone number must include an explicit leading "+" country code in E.164 format (e.g., +919876543210)');
  }
  const afterPlus = trimmed.slice(1);
  if (/[^0-9\s().-]/.test(afterPlus)) {
    throw new Error('Phone number contains invalid characters; expected E.164 format (e.g., +919876543210)');
  }
  const canonical = `+${afterPlus.replace(/[\s().-]+/g, '')}`;
  if (!E164_PHONE_REGEX.test(canonical)) {
    throw new Error('Phone number must be valid E.164 format with country code and 8-15 total digits (e.g., +919876543210)');
  }
  return canonical;
}

export function tryNormalizePhoneToE164(rawPhone: unknown): string | null {
  try {
    return normalizePhoneToE164(rawPhone);
  } catch {
    return null;
  }
}

export const addAccountPhoneSchema = z.object({
  email: z.string().trim().email('A valid current account email is required'),
  password: z.string().min(1, 'Current password is required for re-authentication'),
  phone: z.string().min(1, 'Phone number is required').transform((val, ctx) => {
    try {
      return normalizePhoneToE164(val);
    } catch (err: any) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: err?.message || 'Invalid E.164 phone number',
      });
      return z.NEVER;
    }
  }),
});

export const verifyAccountPhoneOtpSchema = z.object({
  challengeId: z.string().trim().min(1).optional(),
  otpCode: z.string().trim().regex(/^\d{6}$/, 'OTP code must be a 6-digit verification code'),
});

export const registerCampPatientSchema = z.object({
  slotId: z.string().uuid(),
  patientName: z.string().min(2),
  patientPhone: z.string().regex(/^\+?[0-9]{10,14}$/),
  age: z.number().int().min(1).max(130),
  gender: z.enum(['male', 'female', 'other']),
});
