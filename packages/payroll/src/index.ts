/**
 * Indian Statutory Payroll Engine
 * Operates strictly with INTEGER PAISE arithmetic (1 INR = 100 paise).
 */

export interface SalaryBreakdownInput {
  ctcMonthlyPaise: number;
  daysInMonth: number;
  payableDays: number;
  nightShiftsCount?: number;
  nightShiftAllowancePerShiftPaise?: number;
  overtimeHours?: number;
  overtimeRatePerHourPaise?: number;
  consultationFeePerOpdPaise?: number;
  completedConsultationsCount?: number;
  tdsDeductionPaise?: number;
  isEpfApplicable?: boolean;
  isEsiApplicable?: boolean;
  stateCode?: string; // default 'KA' (Karnataka)
}

export interface StatutoryBreakdown {
  epfEmployeePaise: number;
  epfEmployerPaise: number;
  esiEmployeePaise: number;
  esiEmployerPaise: number;
  ptPaise: number;
  tdsPaise: number;
}

export interface PayrollCalculationResult {
  earnings: {
    contractedGrossPaise: number;
    basicPaise: number;
    hraPaise: number;
    daPaise: number;
    specialAllowancePaise: number;
    nightShiftAllowancePaise: number;
    overtimePaise: number;
    consultationFeesPaise: number;
    totalGrossPaise: number;
  };
  deductions: {
    epfEmployeePaise: number;
    esiEmployeePaise: number;
    ptPaise: number;
    tdsPaise: number;
    totalDeductionsPaise: number;
  };
  employerContributions: {
    epfEmployerPaise: number;
    esiEmployerPaise: number;
    totalEmployerContributionPaise: number;
  };
  netPayablePaise: number;
  attendanceSnapshot: {
    daysInMonth: number;
    payableDays: number;
    proRataRatio: number;
  };
}

// Indian Statutory Constants (in Paise)
export const EPF_WAGE_CEILING_PAISE = 1500000; // ₹15,000 / month
export const ESI_WAGE_CEILING_PAISE = 2100000; // ₹21,000 / month
export const KARNATAKA_PT_THRESHOLD_PAISE = 2500000; // ₹25,000 / month
export const KARNATAKA_PT_AMOUNT_PAISE = 20000; // ₹200 / month

/**
 * Calculates Karnataka Professional Tax based on monthly gross earnings.
 */
export function calculateKarnatakaPT(grossEarningsPaise: number): number {
  if (grossEarningsPaise >= KARNATAKA_PT_THRESHOLD_PAISE) {
    return KARNATAKA_PT_AMOUNT_PAISE; // ₹200
  }
  return 0;
}

/**
 * Calculates EPF Employee (12%) and Employer (12%) contributions with ₹15,000 ceiling.
 */
export function calculateEPF(
  basicPaise: number,
  daPaise: number = 0,
  enforceCeiling: boolean = true
): { employee: number; employer: number } {
  const eligibleWages = basicPaise + daPaise;
  const wageBase = enforceCeiling
    ? Math.min(eligibleWages, EPF_WAGE_CEILING_PAISE)
    : eligibleWages;

  // 12% contribution
  const employee = Math.round((wageBase * 12) / 100);
  const employer = Math.round((wageBase * 12) / 100);

  return { employee, employer };
}

/**
 * Calculates ESI Employee (0.75%) and Employer (3.25%) contributions.
 * Applicable only if total gross monthly salary <= ₹21,000.
 */
export function calculateESI(grossPaise: number): { employee: number; employer: number } {
  if (grossPaise > ESI_WAGE_CEILING_PAISE) {
    return { employee: 0, employer: 0 };
  }

  const employee = Math.round((grossPaise * 75) / 10000); // 0.75%
  const employer = Math.round((grossPaise * 325) / 10000); // 3.25%

  return { employee, employer };
}

/**
 * Full Attendance-Linked Indian Payroll Calculation
 */
export function calculateMonthlyPayroll(input: SalaryBreakdownInput): PayrollCalculationResult {
  const {
    ctcMonthlyPaise,
    daysInMonth,
    payableDays,
    nightShiftsCount = 0,
    nightShiftAllowancePerShiftPaise = 50000, // ₹500/night
    overtimeHours = 0,
    overtimeRatePerHourPaise = 0,
    consultationFeePerOpdPaise = 0,
    completedConsultationsCount = 0,
    tdsDeductionPaise = 0,
    isEpfApplicable = true,
    isEsiApplicable = true,
  } = input;

  // Pro-rata ratio based on approved attendance
  const clampedPayableDays = Math.max(0, Math.min(payableDays, daysInMonth));
  const proRataRatio = daysInMonth > 0 ? clampedPayableDays / daysInMonth : 0;

  // Base earnings structure (Standard Indian CTC breakdown)
  // Basic: 40% of CTC
  const contractedBasic = Math.round((ctcMonthlyPaise * 40) / 100);
  // HRA: 40% of Basic
  const contractedHra = Math.round((contractedBasic * 40) / 100);
  // DA: 10% of Basic
  const contractedDa = Math.round((contractedBasic * 10) / 100);
  // Special Allowance: remainder of CTC
  const contractedSpecial = Math.max(
    0,
    ctcMonthlyPaise - (contractedBasic + contractedHra + contractedDa)
  );

  // Apply pro-rata attendance adjustment (in integer paise)
  const basicPaise = Math.round(contractedBasic * proRataRatio);
  const hraPaise = Math.round(contractedHra * proRataRatio);
  const daPaise = Math.round(contractedDa * proRataRatio);
  const specialAllowancePaise = Math.round(contractedSpecial * proRataRatio);

  // Attendance and Clinical Allowances
  const nightShiftAllowancePaise = nightShiftsCount * nightShiftAllowancePerShiftPaise;
  const overtimePaise = Math.round(overtimeHours * overtimeRatePerHourPaise);
  const consultationFeesPaise = completedConsultationsCount * consultationFeePerOpdPaise;

  const totalGrossPaise =
    basicPaise +
    hraPaise +
    daPaise +
    specialAllowancePaise +
    nightShiftAllowancePaise +
    overtimePaise +
    consultationFeesPaise;

  // Statutory Calculations
  let epfEmployeePaise = 0;
  let epfEmployerPaise = 0;
  if (isEpfApplicable) {
    const epf = calculateEPF(basicPaise, daPaise);
    epfEmployeePaise = epf.employee;
    epfEmployerPaise = epf.employer;
  }

  let esiEmployeePaise = 0;
  let esiEmployerPaise = 0;
  if (isEsiApplicable) {
    const esi = calculateESI(totalGrossPaise);
    esiEmployeePaise = esi.employee;
    esiEmployerPaise = esi.employer;
  }

  // Karnataka Professional Tax
  const ptPaise = calculateKarnatakaPT(totalGrossPaise);

  const totalDeductionsPaise =
    epfEmployeePaise + esiEmployeePaise + ptPaise + tdsDeductionPaise;

  const netPayablePaise = Math.max(0, totalGrossPaise - totalDeductionsPaise);

  return {
    earnings: {
      contractedGrossPaise: ctcMonthlyPaise,
      basicPaise,
      hraPaise,
      daPaise,
      specialAllowancePaise,
      nightShiftAllowancePaise,
      overtimePaise,
      consultationFeesPaise,
      totalGrossPaise,
    },
    deductions: {
      epfEmployeePaise,
      esiEmployeePaise,
      ptPaise,
      tdsPaise: tdsDeductionPaise,
      totalDeductionsPaise,
    },
    employerContributions: {
      epfEmployerPaise,
      esiEmployerPaise,
      totalEmployerContributionPaise: epfEmployerPaise + esiEmployerPaise,
    },
    netPayablePaise,
    attendanceSnapshot: {
      daysInMonth,
      payableDays: clampedPayableDays,
      proRataRatio,
    },
  };
}
