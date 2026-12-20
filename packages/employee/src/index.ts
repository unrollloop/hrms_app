import { OrganisationMembership, Person, EmploymentContract, StaffCategoryRecord } from '@minihrms/types';
import { InMemoryMiniHrmsDb } from '@minihrms/database';

export interface StaffListItem {
  membershipId: string;
  organisationId: string;
  personId: string;
  staffCode: string;
  firstName: string;
  lastName: string;
  fullName: string;
  displayName?: string;
  email: string;
  phone: string;
  avatarUrl?: string;
  status: string;
  joinedAt: string;
  primaryCentreId?: string;
  primaryCentreName?: string;
  departmentId?: string;
  departmentName?: string;
  specialization?: string;
  cabinId?: string | null;
  cabinNumber?: string | null;
  staffCategoryId?: string;
  staffCategory?: string;
  staffCategoryCode?: string;
  designation?: string;
  employmentType?: string;
  rbacRoles: string[];
  rbacRole: string;
}

export class EmployeeService {
  constructor(private db: InMemoryMiniHrmsDb) {}

  private toCategoryDto(cat: any): StaffCategoryRecord {
    return {
      id: cat.id,
      organisationId: cat.organisationId ?? null,
      code: cat.code,
      name: cat.name,
      description: cat.description || '',
      isSystem: Boolean(cat.isSystem),
      isActive: cat.isActive === undefined ? true : Boolean(cat.isActive),
      sortOrder: Number(cat.sortOrder ?? 0),
      createdAt: cat.createdAt,
    };
  }

  public ensureOrgStaffCategories(organisationId: string): any[] {
    let orgCats = this.db.staffCategories.filter(c => c.organisationId === organisationId);
    if (orgCats.length === 0 && organisationId) {
      const defaults = this.db.staffCategories.filter(c => !c.organisationId);
      for (const def of defaults) {
        const cloned = {
          ...def,
          id: `${def.id}:${organisationId}`,
          templateId: def.id,
          organisationId,
          isActive: def.isActive === undefined ? 1 : def.isActive,
          isSystem: def.isSystem === undefined ? 1 : def.isSystem,
        };
        this.db.staffCategories.push(cloned);
      }
      orgCats = this.db.staffCategories.filter(c => c.organisationId === organisationId);
    }
    return orgCats.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  }

  public getStaffCategories(organisationId: string, includeInactive: boolean = false): StaffCategoryRecord[] {
    const list = organisationId
      ? this.ensureOrgStaffCategories(organisationId)
      : this.db.staffCategories.filter(c => !c.organisationId);
    return list
      .filter(c => includeInactive || c.isActive === 1 || c.isActive === true)
      .map(c => this.toCategoryDto(c));
  }

  private resolveCategoryForOrg(organisationId: string, ref?: string | null): any | undefined {
    if (!ref) return undefined;
    const norm = String(ref).trim().toLowerCase();
    const orgCats = this.ensureOrgStaffCategories(organisationId);
    return orgCats.find(
      c =>
        c.id.toLowerCase() === norm ||
        (c.templateId && c.templateId.toLowerCase() === norm) ||
        c.code.toLowerCase() === norm ||
        c.name.toLowerCase() === norm
    );
  }

  public createStaffCategory(
    organisationId: string,
    input: { name: string; code?: string; description?: string; sortOrder?: number },
    performedBy: string = 'system'
  ): StaffCategoryRecord {
    const name = String(input.name || '').trim();
    if (!name) {
      throw new Error('Staff category name is required');
    }
    const existing = this.ensureOrgStaffCategories(organisationId);
    if (existing.some(c => c.name.toLowerCase() === name.toLowerCase())) {
      throw new Error(`Staff category "${name}" already exists in this organisation`);
    }
    const code = (
      input.code ||
      name
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, '_')
        .replace(/^_|_$/g, '')
    ).slice(0, 32);

    const record = {
      id: `cat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      organisationId,
      code: code || `CAT_${Date.now()}`,
      name,
      description: input.description?.trim() || '',
      isSystem: 0,
      isActive: 1,
      sortOrder: input.sortOrder !== undefined ? Number(input.sortOrder) : existing.length + 1,
      createdAt: new Date().toISOString(),
    };
    this.db.staffCategories.push(record);
    this.db.logAudit({
      organisationId,
      entityType: 'staff_category',
      entityId: record.id,
      action: 'CREATE',
      performedBy,
      newValues: record,
      reason: `Created configurable staff category "${record.name}"`,
    });
    return this.toCategoryDto(record);
  }

  public updateStaffCategory(
    organisationId: string,
    categoryId: string,
    input: { name?: string; code?: string; description?: string; isActive?: boolean; sortOrder?: number },
    performedBy: string = 'system'
  ): StaffCategoryRecord {
    const orgCats = this.ensureOrgStaffCategories(organisationId);
    const cat = orgCats.find(c => c.id === categoryId || c.templateId === categoryId);
    if (!cat) {
      throw new Error('Staff category not found');
    }
    const oldValues = { name: cat.name, code: cat.code, description: cat.description, isActive: Boolean(cat.isActive) };
    if (input.name !== undefined) {
      const nextName = String(input.name).trim();
      if (!nextName) throw new Error('Staff category name cannot be empty');
      if (orgCats.some(c => c.id !== cat.id && c.name.toLowerCase() === nextName.toLowerCase())) {
        throw new Error(`Staff category "${nextName}" already exists`);
      }
      cat.name = nextName;
    }
    if (input.code !== undefined && String(input.code).trim()) {
      cat.code = String(input.code).trim().toUpperCase().replace(/[^A-Z0-9_]+/g, '_');
    }
    if (input.description !== undefined) {
      cat.description = String(input.description).trim();
    }
    if (input.isActive !== undefined) {
      cat.isActive = input.isActive ? 1 : 0;
    }
    if (input.sortOrder !== undefined) {
      cat.sortOrder = Number(input.sortOrder);
    }

    this.db.logAudit({
      organisationId,
      entityType: 'staff_category',
      entityId: cat.id,
      action: 'UPDATE',
      performedBy,
      oldValues,
      newValues: { name: cat.name, code: cat.code, description: cat.description, isActive: Boolean(cat.isActive) },
      reason: `Updated staff category configuration "${cat.name}"`,
    });
    return this.toCategoryDto(cat);
  }

  public deleteStaffCategory(
    organisationId: string,
    categoryId: string,
    performedBy: string = 'system'
  ): { success: boolean; mode: 'deleted' | 'archived'; message: string } {
    const orgCats = this.ensureOrgStaffCategories(organisationId);
    const cat = orgCats.find(c => c.id === categoryId || c.templateId === categoryId);
    if (!cat) {
      throw new Error('Staff category not found');
    }
    const isAssigned = this.db.memberships.some(
      m =>
        m.organisationId === organisationId &&
        m.status === 'active' &&
        (m.staffCategoryId === cat.id || (cat.templateId && m.staffCategoryId === cat.templateId))
    );
    if (isAssigned || cat.isSystem) {
      cat.isActive = 0;
      this.db.logAudit({
        organisationId,
        entityType: 'staff_category',
        entityId: cat.id,
        action: 'UPDATE',
        performedBy,
        oldValues: { isActive: true },
        newValues: { isActive: false },
        reason: isAssigned
          ? `Archived staff category "${cat.name}" because staff members are assigned`
          : `Deactivated baseline staff category "${cat.name}"`,
      });
      return {
        success: true,
        mode: 'archived',
        message: isAssigned
          ? `"${cat.name}" is assigned to staff members and has been marked inactive.`
          : `"${cat.name}" has been marked inactive.`,
      };
    }

    const idx = this.db.staffCategories.findIndex(c => c.id === cat.id && c.organisationId === organisationId);
    if (idx !== -1) this.db.staffCategories.splice(idx, 1);
    this.db.logAudit({
      organisationId,
      entityType: 'staff_category',
      entityId: cat.id,
      action: 'DELETE',
      performedBy,
      oldValues: cat,
      reason: `Removed unused custom staff category "${cat.name}"`,
    });
    return {
      success: true,
      mode: 'deleted',
      message: `Category "${cat.name}" deleted.`,
    };
  }

  public getStaffMembers(
    organisationId: string,
    search?: string,
    staffCategoryFilter?: string,
    includeInactive: boolean = false
  ): StaffListItem[] {
    const rawOrgMembers = this.db.memberships.filter(
      m => m.organisationId === organisationId && (includeInactive || m.status === 'active')
    );
    const orgMembers = includeInactive
      ? rawOrgMembers
      : rawOrgMembers.filter((m, idx, arr) => arr.findIndex(x => x.personId === m.personId) === idx);
    const orgCategories = this.ensureOrgStaffCategories(organisationId);

    const result: StaffListItem[] = [];
    for (const mem of orgMembers) {
      const person = this.db.persons.find(p => p.id === mem.personId);
      const user = person ? this.db.users.find(u => u.id === person.userId) : undefined;
      const centre = mem.primaryCentreId ? this.db.centres.find(c => c.id === mem.primaryCentreId) : undefined;

      const assignedRoles = this.db.membershipRoles
        .filter(mr => mr.membershipId === mem.id)
        .map(mr => mr.roleName);
      const rbacRoles = assignedRoles.length > 0 ? assignedRoles : ['General Staff'];

      // Resolve Designation independently of category & role
      let designation = (mem as any).designation || 'Staff Member';
      let departmentName = 'General';
      let employmentType = 'permanent';

      if (person?.firstName.includes('Krishna')) {
        designation = (mem as any).designation || (organisationId.includes('prasad') ? 'Director & Chief Eye Surgeon' : 'Visiting Consultant Ophthalmologist');
        departmentName = organisationId.includes('prasad') ? 'Outpatient Ophthalmology' : 'Visiting Consultant Suite';
        employmentType = organisationId.includes('prasad') ? 'permanent' : 'visiting_consultant';
      } else if (person?.firstName.includes('Kavitha')) {
        designation = (mem as any).designation || 'Senior Consultant Cardiologist';
        departmentName = 'Visiting Consultant Suite';
      } else if (person?.firstName.includes('Sowmya')) {
        designation = (mem as any).designation || 'Lead Emergency & ICU Nurse';
        departmentName = 'Critical Care Nursing';
      } else if (person?.firstName.includes('Deepa')) {
        designation = (mem as any).designation || 'Senior Clinical OT Nurse';
        departmentName = 'Inpatient Nursing Department';
      } else if (person?.firstName.includes('Ananya')) {
        designation = (mem as any).designation || 'Front Desk OPD Coordinator';
        departmentName = 'Outpatient Ophthalmology';
      } else if (person?.firstName.includes('Ramesh')) {
        designation = (mem as any).designation || 'Senior Hospital Accountant';
        departmentName = 'Finance & Accounts';
      } else if (person?.firstName.includes('Raghavendra')) {
        designation = (mem as any).designation || 'Hospital Organisation Administrator';
        departmentName = 'Hospital Administration';
      } else if (person?.firstName.includes('Radhika')) {
        designation = (mem as any).designation || 'Lead Human Resources Manager';
        departmentName = 'Human Resources & Workforce';
      } else if (person?.firstName.includes('Suresh')) {
        designation = (mem as any).designation || 'Statutory Payroll Manager';
        departmentName = 'Finance & Payroll Operations';
      } else if (person?.firstName.includes('Vinay')) {
        designation = (mem as any).designation || 'Senior Optometrist & Diagnostics Tech';
        departmentName = 'Clinical Diagnostics & Pathology';
      } else if (person?.firstName.includes('Kavya')) {
        designation = (mem as any).designation || 'Public Relations & Camp Coordinator';
        departmentName = 'Community Outreach';
      } else if (person?.firstName.includes('Manoj') || person?.firstName.includes('Santosh')) {
        designation = (mem as any).designation || 'Hospital Support & Ward Attendant';
        departmentName = 'Hospital Support Services';
      } else if (person?.firstName.includes('Arjun')) {
        designation = (mem as any).designation || 'Cornea & Phaco Clinical Fellow (MS Ophthalmology)';
        departmentName = 'Outpatient Ophthalmology';
      } else if (person?.firstName.includes('Sneha')) {
        designation = (mem as any).designation || 'Consultant Glaucoma Specialist';
        departmentName = 'Outpatient Ophthalmology';
      } else if (person?.firstName.includes('Meenakshi')) {
        designation = (mem as any).designation || 'Senior Cataract & Patient Counsellor';
        departmentName = 'Patient Counselling';
      }

      const matchedDept = (mem as any).departmentId
        ? this.db.departments.find(d => d.id === (mem as any).departmentId && d.organisationId === organisationId)
        : undefined;
      if ((mem as any).departmentName) {
        departmentName = (mem as any).departmentName;
      } else if (matchedDept) {
        departmentName = matchedDept.name;
      }

      const assignedCabin = this.db.cabins.find(
        cb =>
          cb.organisationId === organisationId &&
          (cb.assignedDoctorMembershipId === mem.id ||
            cb.assignedDoctorId === `${person?.firstName || ''} ${person?.lastName || ''}`.trim())
      );

      // Resolve Staff Category cleanly without affecting permissions
      const catRef = (mem as any).staffCategoryId || (mem as any).staffCategory;
      const matchedCat = catRef
        ? orgCategories.find(
            c =>
              c.id === catRef ||
              c.templateId === catRef ||
              c.code.toLowerCase() === String(catRef).toLowerCase() ||
              c.name.toLowerCase() === String(catRef).toLowerCase()
          )
        : undefined;

      const staffCategory = matchedCat?.name || (mem as any).staffCategory || undefined;
      const staffCategoryId = matchedCat?.id || (mem as any).staffCategoryId || undefined;
      const staffCategoryCode = matchedCat?.code || undefined;
      const fullName = `${person?.firstName || ''} ${person?.lastName || ''}`.trim();

      const item: StaffListItem = {
        membershipId: mem.id,
        organisationId: mem.organisationId,
        personId: mem.personId,
        staffCode: mem.staffCode,
        firstName: person?.firstName || '',
        lastName: person?.lastName || '',
        fullName,
        displayName: (mem as any).displayName || fullName,
        email: user?.email || '',
        phone: person?.phone || '',
        avatarUrl: person?.avatarUrl || undefined,
        status: mem.status,
        joinedAt: mem.joinedAt,
        primaryCentreId: mem.primaryCentreId,
        primaryCentreName: centre?.name,
        departmentId: matchedDept?.id || (mem as any).departmentId || undefined,
        departmentName,
        specialization: (mem as any).specialization || undefined,
        cabinId: assignedCabin?.id || null,
        cabinNumber: assignedCabin?.cabinNumber || null,
        staffCategoryId,
        staffCategory,
        staffCategoryCode,
        designation,
        employmentType,
        rbacRoles,
        rbacRole: rbacRoles.join(', '),
      };

      if (staffCategoryFilter && staffCategoryFilter !== 'all') {
        const f = staffCategoryFilter.toLowerCase();
        const matchesCat =
          item.staffCategoryId?.toLowerCase() === f ||
          item.staffCategory?.toLowerCase() === f ||
          item.staffCategoryCode?.toLowerCase() === f ||
          orgCategories.some(
            c => c.id === item.staffCategoryId && c.templateId?.toLowerCase() === f
          );
        if (!matchesCat) continue;
      }

      if (search) {
        const q = search.toLowerCase();
        const matches =
          item.fullName.toLowerCase().includes(q) ||
          item.staffCode.toLowerCase().includes(q) ||
          item.email.toLowerCase().includes(q) ||
          (item.designation || '').toLowerCase().includes(q) ||
          (item.staffCategory || '').toLowerCase().includes(q) ||
          item.rbacRole.toLowerCase().includes(q);
        if (matches) result.push(item);
      } else {
        result.push(item);
      }
    }

    return result;
  }

  public getStaffMemberById(organisationId: string, membershipId: string): StaffListItem | null {
    const list = this.getStaffMembers(organisationId, undefined, undefined, true);
    return list.find(s => s.membershipId === membershipId) || null;
  }

  public getEmployeeById(id: string): any {
    const mem = this.db.memberships.find(m => m.id === id || m.personId === id);
    if (!mem) return null;
    return this.getStaffMemberById(mem.organisationId, mem.id);
  }

  public createEmployee(
    organisationId: string,
    input: any,
    _performedBy: string = 'system',
    callerIsOrgAdmin: boolean = false
  ): any {
    const code = String(input.staffCode || input.employeeCode || `STF-${Math.floor(100 + Math.random() * 900)}`).trim();
    const email = String(input.email || input.officialEmail || `staff.${Date.now()}@prasadnetralaya.org`).trim().toLowerCase();
    const phone = String(input.phone || input.mobileNumber || '+91 98450 00000').trim();
    const normalizedDigits = phone.replace(/\D/g, '');
    const firstName = input.firstName || 'Staff';
    const lastName = input.lastName || 'Member';
    const designation = input.designation || 'Healthcare Professional';
    const defaultCentre = this.db.centres.find(c => c.organisationId === organisationId)?.id || 'centre-prasad-udupi';
    const primaryCentreId = input.primaryCentreId || input.centreId || defaultCentre;

    // Enforce unique email & phone per active staff member in this organisation
    const existingEmailUser = this.db.users.find(u => String(u.email || '').trim().toLowerCase() === email);
    if (existingEmailUser) {
      const existingPerson = this.db.persons.find(p => p.userId === existingEmailUser.id);
      const hasActiveInOrg =
        existingPerson &&
        this.db.memberships.some(
          m => m.organisationId === organisationId && m.personId === existingPerson.id && m.status === 'active'
        );
      if (hasActiveInOrg) {
        throw new Error(`Duplicate email: Active staff member with "${email}" already exists in this organisation.`);
      }
    }

    if (normalizedDigits.length >= 7) {
      const hasActivePhoneInOrg = this.db.memberships.some(m => {
        if (m.organisationId !== organisationId || m.status !== 'active') return false;
        const p = this.db.persons.find(pr => pr.id === m.personId);
        const pDigits = String(p?.phone || '').replace(/\D/g, '');
        if (!pDigits || pDigits.length < 7) return false;
        if (existingEmailUser && p?.userId === existingEmailUser.id) return false;
        return pDigits === normalizedDigits;
      });
      if (hasActivePhoneInOrg) {
        throw new Error(`Duplicate phone: Mobile number "${phone}" is already registered to an active staff member.`);
      }
    }

    // Resolve configurable staff category independently of RBAC roles
    const requestedCatRef = input.staffCategoryId || input.staffCategory || input.category;
    let resolvedCat = this.resolveCategoryForOrg(organisationId, requestedCatRef);
    if (!resolvedCat && requestedCatRef) {
      const legacyMap: Record<string, string> = {
        doctor: 'Doctor – Consultant',
        nurse: 'Nursing',
        technician: 'Optometry',
        receptionist: 'Reception',
        administrative: 'Office',
      };
      const mappedName = legacyMap[String(requestedCatRef).toLowerCase()];
      if (mappedName) {
        resolvedCat = this.resolveCategoryForOrg(organisationId, mappedName);
      }
    }

    // 1. Resolve or create user
    let user = this.db.users.find(u => u.email.toLowerCase() === email);
    if (!user) {
      user = {
        id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        email,
        passwordHash: `!UNINITIALIZED_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`,
        isPlatformSuperadmin: 0,
        mustChangePassword: 1,
        status: 'active',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      this.db.users.push(user);
    }

    // 2. Resolve or create person
    let person = this.db.persons.find(p => p.userId === user!.id);
    if (!person) {
      person = {
        id: `person-${Date.now()}`,
        userId: user.id,
        firstName,
        lastName,
        phone,
        dateOfBirth: '1992-01-01',
        gender: input.gender || 'other',
        avatarUrl: `https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=128&q=80`,
        createdAt: new Date().toISOString(),
      };
      this.db.persons.push(person);
    } else {
      person.firstName = firstName;
      person.lastName = lastName;
      if (phone) person.phone = phone;
    }

    // 3. Reactivate any previously deactivated membership for this person in this org instead of creating a duplicate
    let membership: any = this.db.memberships.find(
      m => m.organisationId === organisationId && m.personId === person!.id
    );
    if (membership) {
      membership.staffCode = code;
      membership.primaryCentreId = primaryCentreId;
      membership.staffCategoryId = resolvedCat?.id || undefined;
      membership.staffCategory =
        resolvedCat?.name || (typeof input.staffCategory === 'string' ? input.staffCategory : undefined);
      membership.designation = designation;
      membership.status = 'active';
      membership.joinedAt = input.joiningDate || membership.joinedAt || new Date().toISOString().slice(0, 10);
      this.db.membershipRoles = this.db.membershipRoles.filter(mr => mr.membershipId !== membership.id);
    } else {
      membership = {
        id: `mem-${Date.now()}`,
        organisationId,
        personId: person.id,
        staffCode: code,
        primaryCentreId,
        staffCategoryId: resolvedCat?.id || undefined,
        staffCategory: resolvedCat?.name || (typeof input.staffCategory === 'string' ? input.staffCategory : undefined),
        designation,
        status: 'active',
        joinedAt: input.joiningDate || new Date().toISOString().slice(0, 10),
        createdAt: new Date().toISOString(),
      };
      this.db.memberships.push(membership);
    }

    // 4. Preserve strict RBAC role separation:
    // Staff category NEVER grants elevated privileges or determines Organisation Admin/Director roles.
    const privilegedRoles = new Set(['Platform Super Admin', 'Organisation Admin', 'Director']);
    let roleName = 'General Staff';
    if (input.rbacRole && typeof input.rbacRole === 'string') {
      const requestedRole = input.rbacRole.trim();
      if (requestedRole === 'Platform Super Admin') {
        throw new Error('Forbidden: Cannot assign Platform Super Admin via staff directory');
      }
      if (privilegedRoles.has(requestedRole) && !callerIsOrgAdmin) {
        throw new Error(`Forbidden: Only Organisation Admin can assign RBAC role "${requestedRole}"`);
      }
      roleName = requestedRole;
    } else if (input.category === 'doctor') {
      roleName = 'Doctor';
    } else if (input.category === 'nurse') {
      roleName = 'Nurse';
    } else if (input.category === 'technician') {
      roleName = 'Lab Technician';
    }

    this.db.membershipRoles.push({
      membershipId: membership.id,
      roleName,
    });

    const item = this.getStaffMemberById(organisationId, membership.id)!;
    return {
      ...item,
      id: membership.id,
      employeeCode: code,
      officialEmail: email,
      mobileNumber: phone,
      category: item.staffCategory || input.category || 'General Staff',
      employmentType: input.employmentType || 'full_time',
      joiningDate: membership.joinedAt,
    };
  }

  public updateStaffMember(
    organisationId: string,
    id: string,
    body: any,
    performedBy: string = 'system'
  ): StaffListItem {
    const mem: any =
      this.db.memberships.find(m => m.id === id && m.organisationId === organisationId) ||
      this.db.memberships.find(m => m.personId === id && m.organisationId === organisationId && m.status === 'active');
    if (!mem) {
      throw new Error('Staff member not found');
    }

    const oldSnapshot = {
      staffCode: mem.staffCode,
      staffCategoryId: mem.staffCategoryId,
      designation: mem.designation,
      status: mem.status,
      primaryCentreId: mem.primaryCentreId,
    };

    const person = this.db.persons.find(p => p.id === mem.personId);
    const user = person ? this.db.users.find(u => u.id === person.userId) : null;

    const requestedEmail = body.officialEmail || body.email;
    const isMultiOrgOrSuper =
      Boolean(user?.isPlatformSuperadmin) ||
      (person &&
        this.db.memberships.some(
          m => m.personId === person.id && m.organisationId !== organisationId && m.status === 'active'
        ));
    if (user && requestedEmail) {
      const nextEmail = String(requestedEmail).trim().toLowerCase();
      if (nextEmail !== user.email.toLowerCase()) {
        if (isMultiOrgOrSuper) {
          throw new Error('Forbidden: Cannot alter global email for a multi-organisation or Super Admin account');
        }
        const emailTaken = this.db.users.some(
          u => u.id !== user.id && String(u.email || '').trim().toLowerCase() === nextEmail
        );
        if (emailTaken) {
          throw new Error(`Duplicate email: "${nextEmail}" is already assigned to another account.`);
        }
        user.email = nextEmail;
      }
    }

    const requestedPhone = body.mobileNumber || body.phone;
    if (person && requestedPhone) {
      const nextPhone = String(requestedPhone).trim();
      if (nextPhone !== String(person.phone || '').trim()) {
        if (isMultiOrgOrSuper) {
          throw new Error('Forbidden: Cannot alter global phone for a multi-organisation or Super Admin account');
        }
        const nextDigits = nextPhone.replace(/\D/g, '');
        if (nextDigits.length >= 7) {
          const phoneTaken = this.db.memberships.some(m => {
            if (m.organisationId !== organisationId || m.status !== 'active' || m.personId === person.id) return false;
            const otherP = this.db.persons.find(pr => pr.id === m.personId);
            return String(otherP?.phone || '').replace(/\D/g, '') === nextDigits;
          });
          if (phoneTaken) {
            throw new Error(`Duplicate phone: Mobile number "${nextPhone}" is already registered to another active staff member.`);
          }
        }
        person.phone = nextPhone;
      }
    }

    if (person) {
      if (body.firstName) person.firstName = body.firstName;
      if (body.lastName !== undefined) person.lastName = body.lastName;
    }

    if (body.status) mem.status = body.status;
    if (body.employeeCode || body.staffCode) mem.staffCode = body.employeeCode || body.staffCode;
    if (body.primaryCentreId) mem.primaryCentreId = body.primaryCentreId;
    if (body.displayName !== undefined) {
      mem.displayName = String(body.displayName).trim() || undefined;
    }
    if (body.departmentId !== undefined) {
      mem.departmentId = body.departmentId || null;
      const d = body.departmentId ? this.db.departments.find(dp => dp.id === body.departmentId && dp.organisationId === organisationId) : undefined;
      if (d) mem.departmentName = d.name;
    }
    if (body.departmentName !== undefined && String(body.departmentName).trim()) {
      mem.departmentName = String(body.departmentName).trim();
    }
    if (body.specialization !== undefined) {
      mem.specialization = String(body.specialization).trim() || undefined;
    }
    if (body.designation !== undefined && String(body.designation).trim()) {
      mem.designation = String(body.designation).trim();
    }

    // Update staff category assignment WITHOUT touching RBAC membershipRoles or permissions
    const categoryInput = body.staffCategoryId !== undefined ? body.staffCategoryId : body.staffCategory;
    if (categoryInput !== undefined) {
      if (categoryInput === '' || categoryInput === null) {
        mem.staffCategoryId = undefined;
        mem.staffCategory = undefined;
      } else {
        const resolved = this.resolveCategoryForOrg(organisationId, categoryInput);
        if (!resolved || resolved.isActive === 0 || resolved.isActive === false) {
          throw new Error(`Invalid or inactive staff category "${categoryInput}" for this organisation`);
        }
        mem.staffCategoryId = resolved.id;
        mem.staffCategory = resolved.name;
      }
    }

    this.db.logAudit({
      organisationId,
      entityType: 'staff_directory',
      entityId: mem.id,
      action: 'UPDATE',
      performedBy,
      oldValues: oldSnapshot,
      newValues: {
        staffCode: mem.staffCode,
        staffCategoryId: mem.staffCategoryId,
        designation: mem.designation,
        status: mem.status,
        primaryCentreId: mem.primaryCentreId,
      },
      reason: 'Updated staff profile, designation, or staff category assignment',
    });

    return this.getStaffMemberById(organisationId, mem.id)!;
  }

  public registerStaffMember(
    organisationId: string,
    input: {
      firstName: string;
      lastName: string;
      email: string;
      phone: string;
      staffCode: string;
      primaryCentreId?: string;
      employmentType: string;
      designation: string;
      departmentId: string;
      joinedAt: string;
    },
    performedByPersonId: string
  ): StaffListItem {
    // 1. Create or resolve user
    let user = this.db.users.find(u => u.email.toLowerCase() === input.email.toLowerCase());
    if (!user) {
      user = {
        id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        email: input.email.toLowerCase(),
        passwordHash: `!UNINITIALIZED_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`,
        isPlatformSuperadmin: 0,
        mustChangePassword: 1,
        status: 'active',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      this.db.users.push(user);
    }

    // 2. Create or resolve person
    let person = this.db.persons.find(p => p.userId === user!.id);
    if (!person) {
      person = {
        id: `person-${Date.now()}`,
        userId: user.id,
        firstName: input.firstName,
        lastName: input.lastName,
        phone: input.phone,
        dateOfBirth: undefined,
        gender: undefined,
        avatarUrl: `https://images.unsplash.com/photo-${1534528741775 + (this.db.persons.length % 5)}?w=128&q=80`,
        emergencyContactName: undefined,
        emergencyContactPhone: undefined,
        createdAt: new Date().toISOString(),
      };
      this.db.persons.push(person);
    }

    // 3. Create organisation membership
    const membership = {
      id: `mem-${Date.now()}`,
      organisationId,
      personId: person.id,
      staffCode: input.staffCode,
      primaryCentreId: input.primaryCentreId,
      status: 'active',
      joinedAt: input.joinedAt,
      createdAt: new Date().toISOString(),
    };
    this.db.memberships.push(membership);

    // 4. Log administrative audit
    this.db.logAudit({
      organisationId,
      entityType: 'staff_profile',
      entityId: membership.id,
      action: 'CREATE',
      performedBy: performedByPersonId,
      newValues: {
        staffCode: input.staffCode,
        fullName: `${input.firstName} ${input.lastName}`,
        designation: input.designation,
        email: input.email,
      },
      reason: 'Onboarded new staff member into hospital directory',
    });

    return this.getStaffMemberById(organisationId, membership.id)!;
  }
}
