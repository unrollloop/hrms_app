import { MedicalCamp, CampSlot, CampRegistration } from '@minihrms/types';
import { InMemoryMiniHrmsDb } from '@minihrms/database';

export class CampService {
  constructor(private db: InMemoryMiniHrmsDb) {}

  public getCamps(organisationId?: string, publicOnly: boolean = false): MedicalCamp[] {
    let camps = this.db.medicalCamps;
    if (organisationId) {
      camps = camps.filter(c => c.organisationId === organisationId);
    }
    if (publicOnly) {
      camps = camps.filter(c => Boolean(c.isPublic) && c.status === 'published');
    }

    return camps.map(c => ({
      id: c.id,
      organisationId: c.organisationId,
      title: c.title,
      venueName: c.venueName,
      address: c.address,
      latitude: c.latitude,
      longitude: c.longitude,
      campDate: c.campDate,
      startTime: c.startTime,
      endTime: c.endTime,
      isPublic: Boolean(c.isPublic),
      status: c.status as any,
      createdAt: c.createdAt,
      ...(publicOnly
        ? {}
        : {
            campNotes: (c as any).campNotes || '',
            dutySpecifications: (c as any).dutySpecifications || {
              optometrist: 1,
              doctor: 1,
              pro: 1,
              driver: 1,
            },
            dutyAssignments: Array.isArray((c as any).dutyAssignments) ? (c as any).dutyAssignments : [],
            staffUpdates: Array.isArray((c as any).staffUpdates) ? (c as any).staffUpdates : [],
          }),
    }));
  }

  public getCampSlots(campId: string): CampSlot[] {
    return this.db.campSlots
      .filter(s => s.campId === campId)
      .map(s => ({
        id: s.id,
        campId: s.campId,
        slotTime: s.slotTime,
        maxCapacity: s.maxCapacity,
        bookedCount: s.bookedCount,
      }));
  }

  public createCamp(
    organisationId: string,
    input: Omit<MedicalCamp, 'id' | 'organisationId' | 'status' | 'createdAt'>,
    slots: { slotTime: string; maxCapacity: number }[] = [],
    performedByPersonId: string = 'system'
  ): MedicalCamp {
    const camp: MedicalCamp = {
      id: `camp-${Date.now()}`,
      organisationId,
      title: input.title,
      venueName: input.venueName,
      address: input.address,
      latitude: input.latitude,
      longitude: input.longitude,
      campDate: input.campDate,
      startTime: input.startTime,
      endTime: input.endTime,
      isPublic: input.isPublic,
      status: 'published',
      createdAt: new Date().toISOString(),
    };

    this.db.medicalCamps.push({
      ...camp,
      isPublic: camp.isPublic ? 1 : 0,
    });

    for (const s of slots) {
      this.db.campSlots.push({
        id: `slot-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        campId: camp.id,
        slotTime: s.slotTime,
        maxCapacity: s.maxCapacity,
        bookedCount: 0,
      });
    }

    this.db.logAudit({
      organisationId,
      entityType: 'medical_camp',
      entityId: camp.id,
      action: 'CREATE',
      performedBy: performedByPersonId,
      newValues: camp,
      reason: 'Published new community outreach medical camp',
    });

    return camp;
  }

  public getRegistrations(campId: string, slotId?: string): CampRegistration[] {
    let regs = this.db.campRegistrations.filter(r => r.campId === campId);
    if (slotId) {
      regs = regs.filter(r => r.slotId === slotId);
    }
    const slotMap = new Map(this.db.campSlots.map(s => [s.id, s.slotTime]));
    return regs.map(r => ({
      ...r,
      gender: r.gender as any,
      status: r.status as any,
      slotTime: slotMap.get(r.slotId) || 'General Slot',
    })) as CampRegistration[];
  }

  public updateRegistrationStatus(
    registrationId: string,
    status: CampRegistration['status'],
    performedByPersonId: string = 'system'
  ): CampRegistration {
    const reg = this.db.campRegistrations.find(r => r.id === registrationId);
    if (!reg) {
      throw new Error('Camp registration not found');
    }

    const previousStatus = reg.status;
    reg.status = status;

    const camp = this.db.medicalCamps.find(c => c.id === reg.campId);
    this.db.logAudit({
      organisationId: camp?.organisationId || 'org-prasad-netralaya',
      entityType: 'camp_registration',
      entityId: reg.id,
      action: 'UPDATE',
      performedBy: performedByPersonId,
      oldValues: { status: previousStatus },
      newValues: { status, patientName: reg.patientName, tokenNumber: reg.tokenNumber },
      reason: `Attendee ${reg.patientName} status updated to ${status}`,
    });

    const slot = this.db.campSlots.find(s => s.id === reg.slotId);
    return {
      ...reg,
      gender: reg.gender as any,
      status: reg.status as any,
      slotTime: slot?.slotTime || 'General Slot',
    } as CampRegistration;
  }

  public registerPatient(
    campId: string,
    slotId: string,
    input: {
      patientName: string;
      patientPhone: string;
      age: number;
      gender: 'male' | 'female' | 'other';
      notes?: string;
    }
  ): CampRegistration {
    const slot = this.db.campSlots.find(s => s.id === slotId && s.campId === campId);
    if (!slot) {
      throw new Error('Camp slot not found');
    }

    // Atomic capacity check
    if (slot.bookedCount >= slot.maxCapacity) {
      throw new Error('Conflict: Selected time slot is fully booked');
    }

    slot.bookedCount += 1;

    const tokenNumber = `TK-${slot.bookedCount.toString().padStart(3, '0')}`;
    const registration: CampRegistration = {
      id: `reg-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      campId,
      slotId,
      patientName: input.patientName,
      patientPhone: input.patientPhone,
      age: input.age,
      gender: input.gender,
      tokenNumber,
      status: 'registered',
      registeredAt: new Date().toISOString(),
      notes: input.notes || 'General vision screening',
    };

    this.db.campRegistrations.push(registration as any);
    return registration;
  }
}
