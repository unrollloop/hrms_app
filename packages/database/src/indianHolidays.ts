export type HolidayType = 'national' | 'state' | 'festival' | 'optional' | 'hospital_custom';

export interface HolidaySeedRecord {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  type: HolidayType;
  state?: string; // 'ALL' | 'Karnataka'
  isOptional?: boolean;
  isTentative?: boolean;
  notes?: string;
}

export interface HolidayOverrideRecord {
  id: string;
  organisationId: string;
  baseHolidayId?: string | null; // null/undefined for org-created custom holidays
  originalDate?: string | null;
  date: string; // effective YYYY-MM-DD
  title: string;
  type: HolidayType;
  isWorkingDay?: boolean;
  isOptional?: boolean;
  isDisabled?: boolean;
  notes?: string;
  updatedBy: string;
  updatedAt: string;
}

export interface EffectiveHolidayRecord {
  id: string;
  baseId?: string | null;
  date: string;
  originalDate?: string | null;
  title: string;
  type: HolidayType;
  state: string;
  isOptional: boolean;
  isTentative: boolean;
  isWorkingDay: boolean;
  isDisabled: boolean;
  isOverridden: boolean;
  isCustom: boolean;
  overrideId?: string;
  notes?: string;
  updatedBy?: string;
  updatedAt?: string;
}

/**
 * Authoritative India National + Karnataka State (DPAR) & Major Festival Holiday Calendar
 * for 2026, 2027, and 2028. Islamic/lunar festival dates may vary by 1 day based on moon sighting.
 */
export const DEFAULT_INDIAN_HOLIDAYS_2026_2028: HolidaySeedRecord[] = [
  // =========================================================================
  // 2026
  // =========================================================================
  { id: 'in-2026-01-15-sankranti', date: '2026-01-15', title: 'Makara Sankranti / Uttarayana Punyakala', type: 'state', state: 'Karnataka' },
  { id: 'in-2026-01-26-republic', date: '2026-01-26', title: 'Republic Day', type: 'national', state: 'ALL' },
  { id: 'in-2026-02-15-shivaratri', date: '2026-02-15', title: 'Maha Shivaratri', type: 'festival', state: 'Karnataka', isOptional: true },
  { id: 'in-2026-03-04-holi', date: '2026-03-04', title: 'Holi', type: 'festival', state: 'ALL', isOptional: true },
  { id: 'in-2026-03-19-ugadi', date: '2026-03-19', title: 'Ugadi Festival', type: 'state', state: 'Karnataka' },
  { id: 'in-2026-03-21-eid-fitr', date: '2026-03-21', title: 'Khutub-E-Ramzan (Eid-ul-Fitr)', type: 'state', state: 'ALL', isTentative: true },
  { id: 'in-2026-03-26-ram-navami', date: '2026-03-26', title: 'Sri Rama Navami', type: 'festival', state: 'ALL', isOptional: true },
  { id: 'in-2026-03-31-mahaveer', date: '2026-03-31', title: 'Mahaveer Jayanti', type: 'state', state: 'Karnataka' },
  { id: 'in-2026-04-03-good-friday', date: '2026-04-03', title: 'Good Friday', type: 'state', state: 'ALL' },
  { id: 'in-2026-04-14-ambedkar', date: '2026-04-14', title: 'Dr. B. R. Ambedkar Jayanti', type: 'state', state: 'ALL' },
  { id: 'in-2026-04-20-basava', date: '2026-04-20', title: 'Basava Jayanti / Akshaya Tritiya', type: 'state', state: 'Karnataka' },
  { id: 'in-2026-05-01-may-day', date: '2026-05-01', title: 'May Day (Labour Day)', type: 'state', state: 'Karnataka' },
  { id: 'in-2026-05-27-bakrid', date: '2026-05-27', title: 'Bakrid (Eid-ul-Zuha)', type: 'state', state: 'ALL', isTentative: true },
  { id: 'in-2026-06-26-muharram', date: '2026-06-26', title: 'Last Day of Muharram', type: 'state', state: 'ALL', isTentative: true },
  { id: 'in-2026-08-15-independence', date: '2026-08-15', title: 'Independence Day', type: 'national', state: 'ALL' },
  { id: 'in-2026-08-26-eid-milad', date: '2026-08-26', title: 'Eid-Milad (Milad-un-Nabi)', type: 'state', state: 'ALL', isTentative: true },
  { id: 'in-2026-09-14-ganesh', date: '2026-09-14', title: 'Varasiddhi Vinayaka Vrata (Ganesh Chaturthi)', type: 'state', state: 'Karnataka' },
  { id: 'in-2026-10-02-gandhi', date: '2026-10-02', title: 'Mahatma Gandhi Jayanti', type: 'national', state: 'ALL' },
  { id: 'in-2026-10-20-dussehra', date: '2026-10-20', title: 'Mahanavami / Ayudha Puja / Vijayadashami', type: 'state', state: 'ALL' },
  { id: 'in-2026-10-26-valmiki', date: '2026-10-26', title: 'Maharishi Valmiki Jayanti', type: 'state', state: 'Karnataka' },
  { id: 'in-2026-11-01-rajyotsava', date: '2026-11-01', title: 'Kannada Rajyotsava', type: 'state', state: 'Karnataka' },
  { id: 'in-2026-11-08-diwali', date: '2026-11-08', title: 'Deepavali (Diwali)', type: 'festival', state: 'ALL' },
  { id: 'in-2026-11-16-kanakadasa', date: '2026-11-16', title: 'Kanakadasa Jayanti', type: 'state', state: 'Karnataka' },
  { id: 'in-2026-11-24-guru-nanak', date: '2026-11-24', title: 'Guru Nanak Jayanti', type: 'festival', state: 'ALL', isOptional: true },
  { id: 'in-2026-12-25-christmas', date: '2026-12-25', title: 'Christmas Day', type: 'state', state: 'ALL' },

  // =========================================================================
  // 2027
  // =========================================================================
  { id: 'in-2027-01-15-sankranti', date: '2027-01-15', title: 'Makara Sankranti / Uttarayana Punyakala', type: 'state', state: 'Karnataka' },
  { id: 'in-2027-01-26-republic', date: '2027-01-26', title: 'Republic Day', type: 'national', state: 'ALL' },
  { id: 'in-2027-03-06-shivaratri', date: '2027-03-06', title: 'Maha Shivaratri', type: 'state', state: 'Karnataka' },
  { id: 'in-2027-03-10-eid-fitr', date: '2027-03-10', title: 'Khutub-E-Ramzan (Eid-ul-Fitr)', type: 'state', state: 'ALL', isTentative: true },
  { id: 'in-2027-03-22-holi', date: '2027-03-22', title: 'Holi', type: 'festival', state: 'ALL', isOptional: true },
  { id: 'in-2027-03-26-good-friday', date: '2027-03-26', title: 'Good Friday', type: 'state', state: 'ALL' },
  { id: 'in-2027-04-07-ugadi', date: '2027-04-07', title: 'Ugadi Festival', type: 'state', state: 'Karnataka' },
  { id: 'in-2027-04-14-ambedkar', date: '2027-04-14', title: 'Dr. B. R. Ambedkar Jayanti', type: 'state', state: 'ALL' },
  { id: 'in-2027-04-15-ram-navami', date: '2027-04-15', title: 'Sri Rama Navami', type: 'festival', state: 'ALL', isOptional: true },
  { id: 'in-2027-05-01-may-day', date: '2027-05-01', title: 'May Day (Labour Day)', type: 'state', state: 'Karnataka' },
  { id: 'in-2027-05-17-bakrid', date: '2027-05-17', title: 'Bakrid (Eid-ul-Zuha)', type: 'state', state: 'ALL', isTentative: true },
  { id: 'in-2027-06-16-muharram', date: '2027-06-16', title: 'Last Day of Muharram', type: 'state', state: 'ALL', isTentative: true },
  { id: 'in-2027-08-15-independence', date: '2027-08-15', title: 'Independence Day', type: 'national', state: 'ALL' },
  { id: 'in-2027-09-04-ganesh', date: '2027-09-04', title: 'Varasiddhi Vinayaka Vrata (Ganesh Chaturthi)', type: 'state', state: 'Karnataka' },
  { id: 'in-2027-09-29-mahalaya', date: '2027-09-29', title: 'Mahalaya Amavasye', type: 'state', state: 'Karnataka' },
  { id: 'in-2027-10-02-gandhi', date: '2027-10-02', title: 'Mahatma Gandhi Jayanti', type: 'national', state: 'ALL' },
  { id: 'in-2027-10-09-dussehra', date: '2027-10-09', title: 'Vijayadashami (Dussehra)', type: 'festival', state: 'ALL' },
  { id: 'in-2027-10-15-valmiki', date: '2027-10-15', title: 'Maharishi Valmiki Jayanti', type: 'state', state: 'Karnataka' },
  { id: 'in-2027-10-28-naraka', date: '2027-10-28', title: 'Naraka Chaturdashi', type: 'state', state: 'Karnataka' },
  { id: 'in-2027-10-29-diwali', date: '2027-10-29', title: 'Deepavali (Diwali)', type: 'festival', state: 'ALL' },
  { id: 'in-2027-10-30-balipadyami', date: '2027-10-30', title: 'Balipadyami / Deepavali', type: 'state', state: 'Karnataka' },
  { id: 'in-2027-11-01-rajyotsava', date: '2027-11-01', title: 'Kannada Rajyotsava', type: 'state', state: 'Karnataka' },
  { id: 'in-2027-11-16-kanakadasa', date: '2027-11-16', title: 'Kanakadasa Jayanti', type: 'state', state: 'Karnataka' },
  { id: 'in-2027-12-25-christmas', date: '2027-12-25', title: 'Christmas Day', type: 'state', state: 'ALL' },

  // =========================================================================
  // 2028
  // =========================================================================
  { id: 'in-2028-01-15-sankranti', date: '2028-01-15', title: 'Makara Sankranti / Uttarayana Punyakala', type: 'state', state: 'Karnataka' },
  { id: 'in-2028-01-26-republic', date: '2028-01-26', title: 'Republic Day', type: 'national', state: 'ALL' },
  { id: 'in-2028-02-23-shivaratri', date: '2028-02-23', title: 'Maha Shivaratri', type: 'state', state: 'Karnataka' },
  { id: 'in-2028-02-27-eid-fitr', date: '2028-02-27', title: 'Khutub-E-Ramzan (Eid-ul-Fitr)', type: 'state', state: 'ALL', isTentative: true },
  { id: 'in-2028-03-11-holi', date: '2028-03-11', title: 'Holi', type: 'festival', state: 'ALL', isOptional: true },
  { id: 'in-2028-03-27-ugadi', date: '2028-03-27', title: 'Chandramana Ugadi Festival', type: 'state', state: 'Karnataka' },
  { id: 'in-2028-04-03-ram-navami', date: '2028-04-03', title: 'Sri Rama Navami', type: 'festival', state: 'ALL', isOptional: true },
  { id: 'in-2028-04-14-ambedkar-gf', date: '2028-04-14', title: 'Dr. B. R. Ambedkar Jayanti / Good Friday', type: 'state', state: 'ALL' },
  { id: 'in-2028-04-27-basava', date: '2028-04-27', title: 'Basava Jayanti', type: 'state', state: 'Karnataka' },
  { id: 'in-2028-05-01-may-day', date: '2028-05-01', title: 'May Day (Labour Day)', type: 'state', state: 'Karnataka' },
  { id: 'in-2028-05-05-bakrid', date: '2028-05-05', title: 'Bakrid (Eid-ul-Zuha)', type: 'state', state: 'ALL', isTentative: true },
  { id: 'in-2028-06-04-muharram', date: '2028-06-04', title: 'Last Day of Muharram', type: 'state', state: 'ALL', isTentative: true },
  { id: 'in-2028-08-03-eid-milad', date: '2028-08-03', title: 'Eid-Milad (Milad-un-Nabi)', type: 'state', state: 'ALL', isTentative: true },
  { id: 'in-2028-08-15-independence', date: '2028-08-15', title: 'Independence Day', type: 'national', state: 'ALL' },
  { id: 'in-2028-08-23-ganesh', date: '2028-08-23', title: 'Varasiddhi Vinayaka Vrata (Ganesh Chaturthi)', type: 'state', state: 'Karnataka' },
  { id: 'in-2028-09-18-mahalaya', date: '2028-09-18', title: 'Mahalaya Amavasye', type: 'state', state: 'Karnataka' },
  { id: 'in-2028-09-26-mahanavami', date: '2028-09-26', title: 'Mahanavami / Ayudha Puja', type: 'state', state: 'Karnataka' },
  { id: 'in-2028-09-27-dussehra', date: '2028-09-27', title: 'Vijayadashami (Dussehra)', type: 'state', state: 'ALL' },
  { id: 'in-2028-10-02-gandhi', date: '2028-10-02', title: 'Mahatma Gandhi Jayanti', type: 'national', state: 'ALL' },
  { id: 'in-2028-10-03-valmiki', date: '2028-10-03', title: 'Maharishi Valmiki Jayanti', type: 'state', state: 'Karnataka' },
  { id: 'in-2028-10-17-diwali', date: '2028-10-17', title: 'Deepavali (Diwali / Balipadyami)', type: 'festival', state: 'ALL' },
  { id: 'in-2028-11-01-rajyotsava', date: '2028-11-01', title: 'Kannada Rajyotsava', type: 'state', state: 'Karnataka' },
  { id: 'in-2028-11-06-kanakadasa', date: '2028-11-06', title: 'Kanakadasa Jayanti', type: 'state', state: 'Karnataka' },
  { id: 'in-2028-12-25-christmas', date: '2028-12-25', title: 'Christmas Day', type: 'state', state: 'ALL' },
];

export function resolveEffectiveHolidays(
  organisationId: string,
  holidayOverrides: HolidayOverrideRecord[] = [],
  options?: { year?: number; startDate?: string; endDate?: string; includeDisabled?: boolean }
): EffectiveHolidayRecord[] {
  const orgOverrides = holidayOverrides
    .filter(o => o.organisationId === organisationId)
    .slice()
    .sort((a, b) => String(a.updatedAt || '').localeCompare(String(b.updatedAt || '')));
  const overrideByBaseId = new Map<string, HolidayOverrideRecord>();
  const customOverrides: HolidayOverrideRecord[] = [];

  for (const ov of orgOverrides) {
    if (ov.baseHolidayId) {
      overrideByBaseId.set(ov.baseHolidayId, ov);
    } else {
      customOverrides.push(ov);
    }
  }

  const combined: EffectiveHolidayRecord[] = [];

  for (const base of DEFAULT_INDIAN_HOLIDAYS_2026_2028) {
    const ov = overrideByBaseId.get(base.id);
    if (ov) {
      combined.push({
        id: base.id,
        baseId: base.id,
        date: ov.date || base.date,
        originalDate: base.date,
        title: ov.title || base.title,
        type: ov.type || base.type,
        state: base.state || 'ALL',
        isOptional: ov.isOptional !== undefined ? Boolean(ov.isOptional) : Boolean(base.isOptional),
        isTentative: Boolean(base.isTentative),
        isWorkingDay: Boolean(ov.isWorkingDay),
        isDisabled: Boolean(ov.isDisabled),
        isOverridden: true,
        isCustom: false,
        overrideId: ov.id,
        notes: ov.notes || base.notes,
        updatedBy: ov.updatedBy,
        updatedAt: ov.updatedAt,
      });
    } else {
      combined.push({
        id: base.id,
        baseId: base.id,
        date: base.date,
        originalDate: base.date,
        title: base.title,
        type: base.type,
        state: base.state || 'ALL',
        isOptional: Boolean(base.isOptional),
        isTentative: Boolean(base.isTentative),
        isWorkingDay: false,
        isDisabled: false,
        isOverridden: false,
        isCustom: false,
        notes: base.notes,
      });
    }
  }

  for (const custom of customOverrides) {
    combined.push({
      id: custom.id,
      baseId: null,
      date: custom.date,
      originalDate: null,
      title: custom.title,
      type: custom.type || 'hospital_custom',
      state: 'ORG',
      isOptional: Boolean(custom.isOptional),
      isTentative: false,
      isWorkingDay: Boolean(custom.isWorkingDay),
      isDisabled: Boolean(custom.isDisabled),
      isOverridden: false,
      isCustom: true,
      overrideId: custom.id,
      notes: custom.notes,
      updatedBy: custom.updatedBy,
      updatedAt: custom.updatedAt,
    });
  }

  const filtered = combined.filter(h => {
    if (!options?.includeDisabled && h.isDisabled) return false;
    if (options?.year && !h.date.startsWith(`${options.year}-`)) return false;
    if (options?.startDate && h.date < options.startDate) return false;
    if (options?.endDate && h.date > options.endDate) return false;
    return true;
  });

  filtered.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
  return filtered;
}
