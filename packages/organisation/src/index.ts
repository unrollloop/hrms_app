import { Organisation, Centre, Department } from '@minihrms/types';
import { InMemoryMiniHrmsDb } from '@minihrms/database';

export class OrganisationService {
  constructor(private db: InMemoryMiniHrmsDb) {}

  public getOrganisations(): Organisation[] {
    return this.db.organisations.map(o => ({
      id: o.id,
      name: o.name,
      code: o.code,
      logoUrl: o.logoUrl || undefined,
      status: o.status as any,
      createdAt: o.createdAt,
      updatedAt: o.updatedAt,
    }));
  }

  public getOrganisationById(orgId: string): Organisation | null {
    const org = this.db.organisations.find(o => o.id === orgId);
    if (!org) return null;
    return {
      id: org.id,
      name: org.name,
      code: org.code,
      logoUrl: org.logoUrl || undefined,
      status: org.status as any,
      createdAt: org.createdAt,
      updatedAt: org.updatedAt,
    };
  }

  public createOrganisation(input: { name: string; code: string; logoUrl?: string }): Organisation {
    const existing = this.db.organisations.find(o => o.code === input.code);
    if (existing) {
      throw new Error(`Organisation with code ${input.code} already exists`);
    }

    const newOrg: Organisation = {
      id: `org-${Date.now()}`,
      name: input.name,
      code: input.code.toUpperCase(),
      logoUrl: input.logoUrl,
      status: 'active',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    this.db.organisations.push(newOrg);
    return newOrg;
  }

  public getCentres(organisationId: string): Centre[] {
    return this.db.centres
      .filter(c => c.organisationId === organisationId)
      .map(c => ({
        id: c.id,
        organisationId: c.organisationId,
        name: c.name,
        code: c.code,
        address: c.address,
        city: c.city,
        state: c.state,
        pincode: c.pincode,
        isActive: Boolean(c.isActive),
        createdAt: c.createdAt,
      }));
  }

  public createCentre(organisationId: string, input: Omit<Centre, 'id' | 'organisationId' | 'isActive' | 'createdAt'>): Centre {
    const newCentre: Centre = {
      id: `centre-${Date.now()}`,
      organisationId,
      name: input.name,
      code: input.code.toUpperCase(),
      address: input.address,
      city: input.city,
      state: input.state,
      pincode: input.pincode,
      isActive: true,
      createdAt: new Date().toISOString(),
    };

    this.db.centres.push({
      ...newCentre,
      isActive: 1,
    });
    return newCentre;
  }

  public getDepartments(organisationId: string): Department[] {
    return this.db.departments
      .filter(d => d.organisationId === organisationId)
      .map(d => ({
        id: d.id,
        organisationId: d.organisationId,
        centreId: d.centreId || undefined,
        name: d.name,
        code: d.code,
        isClinical: Boolean(d.isClinical),
        createdAt: d.createdAt,
      }));
  }

  public createDepartment(organisationId: string, input: { centreId?: string; name: string; code: string; isClinical?: boolean }): Department {
    const newDept: Department = {
      id: `dept-${Date.now()}`,
      organisationId,
      centreId: input.centreId,
      name: input.name,
      code: input.code.toUpperCase(),
      isClinical: input.isClinical ?? true,
      createdAt: new Date().toISOString(),
    };

    this.db.departments.push({
      ...newDept,
      isClinical: newDept.isClinical ? 1 : 0,
    });
    return newDept;
  }
}
