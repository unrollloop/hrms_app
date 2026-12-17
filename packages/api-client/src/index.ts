import {
  Organisation,
  Centre,
  Department,
  ShiftDefinition,
  Geofence,
  AttendanceEvent,
  DoctorAvailabilityStatus,
  DoctorStatusDelegation,
  MedicalCamp,
  CampSlot,
  AuditLog,
} from '@minihrms/types';

export interface ApiClientConfig {
  baseUrl: string;
  getToken?: () => string | null;
  getOrganisationId?: () => string | null;
}

export class MiniHrmsApiClient {
  private baseUrl: string;
  private getToken: () => string | null;
  private getOrganisationId: () => string | null;

  constructor(config: ApiClientConfig) {
    this.baseUrl = config.baseUrl.replace(/\/$/, '');
    this.getToken = config.getToken || (() => null);
    this.getOrganisationId = config.getOrganisationId || (() => null);
  }

  private async request<T>(path: string, options: RequestInit = {}): Promise<T> {
    const url = `${this.baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...((options.headers as Record<string, string>) || {}),
    };

    const token = this.getToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const orgId = this.getOrganisationId();
    if (orgId && !headers['X-Organisation-ID']) {
      headers['X-Organisation-ID'] = orgId;
    }

    const res = await fetch(url, {
      ...options,
      headers,
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || data.message || `Request failed with status ${res.status}`);
    }

    return data as T;
  }

  // Auth
  public async login(email: string, password: string) {
    return this.request<{
      token: string;
      user: any;
      person: any;
      memberships: any[];
    }>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  }

  public async getMemberships() {
    return this.request<any[]>('/api/v1/auth/memberships');
  }

  // Organisations & Centres
  public async getOrganisations() {
    return this.request<Organisation[]>('/api/v1/organisations');
  }

  public async getCentres() {
    return this.request<Centre[]>('/api/v1/centres');
  }

  public async getDepartments() {
    return this.request<Department[]>('/api/v1/departments');
  }

  // Staff Directory
  public async getStaff(search?: string) {
    const query = search ? `?search=${encodeURIComponent(search)}` : '';
    return this.request<any[]>(`/api/v1/staff${query}`);
  }

  public async registerStaff(data: any) {
    return this.request<any>('/api/v1/staff', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  // Rosters & Shifts
  public async getShifts() {
    return this.request<ShiftDefinition[]>('/api/v1/roster/shifts');
  }

  public async getRosterAssignments(date?: string) {
    const query = date ? `?date=${encodeURIComponent(date)}` : '';
    return this.request<any[]>(`/api/v1/roster/assignments${query}`);
  }

  public async assignShift(data: any) {
    return this.request<any>('/api/v1/roster/assignments', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  // Geofences & Attendance
  public async getGeofences() {
    return this.request<Geofence[]>('/api/v1/geofences');
  }

  public async createGeofence(data: any) {
    return this.request<Geofence>('/api/v1/geofences', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  public async checkIn(data: any) {
    return this.request<AttendanceEvent>('/api/v1/attendance/check-in', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  public async checkOut(data: any) {
    return this.request<AttendanceEvent>('/api/v1/attendance/check-out', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  public async getAttendanceHistory(membershipId?: string) {
    const query = membershipId ? `?membershipId=${encodeURIComponent(membershipId)}` : '';
    return this.request<any[]>(`/api/v1/attendance/history${query}`);
  }

  public async correctAttendance(data: any) {
    return this.request<any>('/api/v1/attendance/corrections', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  // Doctor Availability
  public async getDoctorStatusBoard() {
    return this.request<DoctorAvailabilityStatus[]>('/api/v1/doctor-status/board');
  }

  public async updateDoctorStatus(data: any) {
    return this.request<any>('/api/v1/doctor-status/update', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  public async getDoctorDelegations() {
    return this.request<DoctorStatusDelegation[]>('/api/v1/doctor-status/delegations');
  }

  public async createDoctorDelegation(data: any) {
    return this.request<any>('/api/v1/doctor-status/delegations', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  // Payroll
  public async processPayroll(month: string) {
    return this.request<any>('/api/v1/payroll/process', {
      method: 'POST',
      body: JSON.stringify({ payrollMonth: month }),
    });
  }

  public async getPayrollRuns() {
    return this.request<any[]>('/api/v1/payroll/runs');
  }

  public async approvePayroll(payrollRunId: string) {
    return this.request<any>(`/api/v1/payroll/runs/${payrollRunId}/approve`, {
      method: 'POST',
    });
  }

  // Medical Camps
  public async getCamps(publicOnly: boolean = false) {
    const query = publicOnly ? '?public=true' : '';
    return this.request<MedicalCamp[]>(`/api/v1/camps${query}`);
  }

  public async getCampSlots(campId: string) {
    return this.request<CampSlot[]>(`/api/v1/camps/${campId}/slots`);
  }

  public async registerCampPatient(campId: string, data: any) {
    return this.request<any>(`/api/v1/camps/${campId}/register`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  // Audit Logs
  public async getAuditLogs() {
    return this.request<AuditLog[]>('/api/v1/audit/logs');
  }
}
