import { parseDateLocal, formatDateLocal, sickPayFraction } from "./shiftFilters.js";
import { getSalaryMonthOf, getSalaryCycleRange } from "./salaryCycle.js";
import {
  isGlobalWorker,
  getHourlyRate,
  getMonthlySalary,
  isGlobalOvertimeIncluded,
} from "./employment.js";
import { computeTieredBreakdown } from "./overtimeUtils.js";
import { getExtraFunds } from "./funds.js";
import { getMonthBonuses, monthKeyOf } from "./bonuses.js";
import {
  summarizeNightHours,
  getContractMinimums,
  compareToMinimum,
  sumContractHours,
} from "./workHours.js";
import {
  INCOME_TAX_BRACKETS,
  CREDIT_POINT_VALUE,
  PENSION_CREDIT_RATE,
  PENSION_CREDIT_MAX_RATE,
  PENSION_CREDIT_SALARY_CAP,
  NI_REDUCED_THRESHOLD,
  NI_MAX_INCOME,
  NI_RATES,
  STUDY_FUND_SALARY_CEILING,
  SECONDARY_JOB_TAX_RATE,
} from "../constants/israeliTax.js";
import { t } from "../../../shared/i18n";

/**
 * Income tax mode of a job.
 *  - "regular": main job (or the only job): brackets + credit points.
 *  - "secondary": additional job without a tax coordination: flat top rate,
 *    no credit points.
 *  - "coordinated": additional job with a tax coordination (תיאום מס):
 *    flat rate taken from the coordination certificate. Some certificates
 *    are stepped: `rate` until the job's gross, added up from the
 *    coordination's start month to the end of the tax year, reaches
 *    `threshold`, and `aboveRate` on everything after that (e.g. 4% on the
 *    first ₪24,000, 31% above). Months of the year before the coordination
 *    started are withheld like an additional job without one.
 */
const validRate = (v) => {
  if (v === "" || v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 50 ? n / 100 : null;
};

/** Month (1–12) of the tax year the coordination starts in; 1 by default. */
export const coordinationStartMonth = (config) => {
  const m = Math.round(Number(config?.coordinationStartMonth));
  return m >= 1 && m <= 12 ? m : 1;
};

export const getTaxMode = (config, monthKey = null) => {
  if (config?.isPrimaryJob !== false) return { mode: "regular", rate: null };
  const coordinated = Number(config.coordinatedTaxRate);
  const month = monthKey ? Number(monthKey.slice(5, 7)) : null;
  const started = !month || month >= coordinationStartMonth(config);
  if (
    config.taxCoordination &&
    started &&
    Number.isFinite(coordinated) &&
    coordinated >= 0 &&
    coordinated <= 50
  ) {
    const rate = coordinated / 100;
    const threshold = Number(config.coordinationThreshold);
    const aboveRate = validRate(config.coordinationAboveRate);
    if (threshold > 0 && aboveRate !== null) {
      return { mode: "coordinated", rate, threshold, aboveRate };
    }
    return { mode: "coordinated", rate };
  }
  return { mode: "secondary", rate: SECONDARY_JOB_TAX_RATE };
};

/**
 * Income tax of a non-regular job (flat, or stepped by the coordination).
 * `prior` is the job's taxable income already counted toward the
 * coordination threshold in earlier months of the tax year.
 */
export const flatModeTax = (taxable, taxMode, prior = 0) => {
  if (taxMode.threshold > 0 && Number.isFinite(taxMode.aboveRate)) {
    const remaining = Math.max(0, taxMode.threshold - prior);
    return (
      Math.min(taxable, remaining) * taxMode.rate +
      Math.max(0, taxable - remaining) * taxMode.aboveRate
    );
  }
  return taxable * taxMode.rate;
};

// Where earlier months' shifts come from, for the cumulative coordination
// threshold: (jobConfig, monthIndex, year) => that salary month's shifts
// with .earned. The app sets it from its shifts state (useShifts).
let monthShiftsSource = null;
export const setCoordinationShiftsSource = (fn) => {
  monthShiftsSource = fn;
};

/**
 * Taxable income of this job from the coordination's start month up to the
 * month before `monthKey`, in the same tax year. 0 without a stepped
 * coordination, a month, or a shifts source.
 */
export const coordinationPriorTaxable = (config, monthKey) => {
  const taxMode = getTaxMode(config, monthKey);
  if (!(taxMode.threshold > 0) || !monthKey || !monthShiftsSource) return 0;
  const year = Number(monthKey.slice(0, 4));
  const month = Number(monthKey.slice(5, 7));
  let prior = 0;
  for (let m = coordinationStartMonth(config); m < month; m++) {
    const key = `${year}-${String(m).padStart(2, "0")}`;
    const shifts = monthShiftsSource(config, m - 1, year) || [];
    const stats = calculateNetSalary(shifts, { ...config, coordinationPriorTaxable: prior }, key);
    prior += stats.taxInfo.taxable;
  }
  return prior;
};

const pctText = (r) => `${Math.round((r || 0) * 1000) / 10}%`;

/**
 * Short Hebrew description of how a job's income tax is withheld, from the
 * result of calculateNetSalary. null for a main job (brackets + credit
 * points), which needs no note.
 */
export const describeTaxMode = (stats) => {
  if (!stats || stats.taxMode === "regular") return null;
  if (stats.taxMode === "coordinated") {
    if (stats.coordinationThreshold > 0) {
      const amount = Math.round(stats.coordinationThreshold).toLocaleString();
      return t("תיאום מס: {0} עד ₪{1} מצטבר, {2} מעל", pctText(stats.flatTaxRate), amount, pctText(stats.coordinationAboveRate));
    }
    return t("תיאום מס: {0}", pctText(stats.flatTaxRate));
  }
  return t("עבודה נוספת: {0} ללא נקודות זיכוי", pctText(stats.flatTaxRate));
};

/**
 * Returns a function giving each sick shift its day number in the sick
 * streak. Uses shift.sickDay when the caller worked it out over all shifts
 * (a streak can start in the previous month); otherwise counts sick days on
 * consecutive calendar dates among the shifts given. Call it on shifts in
 * date order.
 */
const sickDayCounter = () => {
  let prevSickDate = null;
  let count = 0;
  return (shift) => {
    const prev = parseDateLocal(shift.date);
    prev.setDate(prev.getDate() - 1);
    count = prevSickDate === formatDateLocal(prev) ? count + 1 : 1;
    prevSickDate = shift.date;
    if (Number(shift.sickDay) > 0) count = Number(shift.sickDay);
    return count;
  };
};

/**
 * Gross for a global (monthly salary) worker:
 * fixed salary, minus the unpaid part of sick days, plus per-shift bonuses,
 * plus overtime only when it is NOT included in the global salary.
 */
const computeGlobalGross = (sortedShifts, config) => {
  const rate = getHourlyRate(config);
  const includeOvertime = !isGlobalOvertimeIncluded(config);
  const nextSickDay = sickDayCounter();
  let sickDeduction = 0;
  let sicknessPay = 0;
  let overtimePay = 0;
  let bonuses = 0;

  sortedShifts.forEach((shift) => {
    const hours = Number(shift.totalHours || 0);
    if (shift.type === "מחלה") {
      const dayValue = hours * rate;
      const paid = dayValue * sickPayFraction(nextSickDay(shift));
      sicknessPay += paid;
      sickDeduction += dayValue - paid;
      return;
    }
    bonuses += Number(shift.bonus || 0);
    if (includeOvertime && (shift.type === "עבודה" || shift.type === "שבת")) {
      let workHours = hours;
      if (config.isBreakDeducted && workHours > 6) {
        workHours -= Number(config.breakDeduction || 0) / 60;
      }
      const percent = Number(shift.hourlyPercent || 100) / 100;
      computeTieredBreakdown(workHours, rate, percent, config).forEach((b) => {
        if (b.multiplier > 1) overtimePay += b.amount;
      });
    }
  });

  const baseSalary = getMonthlySalary(config);
  const workGross = Math.max(0, baseSalary - sickDeduction) + overtimePay + bonuses;
  // sicknessPay is reported for the payslip, but it is already part of the
  // fixed salary, so it is not added on top of workGross.
  return { workGross, sicknessPay, sickDeduction, overtimePay, baseSalary };
};

/**
 * @param monthKey salary month ("YYYY-MM") the shifts belong to; selects the
 *   one-month bonuses. Without it only every-month bonuses are counted.
 * @param projection optional forecast of the rest of the month (hourly jobs):
 *   { extraWorkGross, extraWorkShifts } work pay (without travel) and work
 *   days with daily travel, not yet logged.
 *   They are added before tax, so brackets, credit points and fixed monthly
 *   items (bonuses, fixed travel) are computed once on the whole month.
 */
export const calculateNetSalary = (monthlyShifts, config, monthKey = null, projection = null) => {
  const hourlyRate = getHourlyRate(config);
  const isGlobal = isGlobalWorker(config);
  const creditPoints = Number(config.creditPoints || 2.25);
  const pensionRate = Number(config.pensionRate || 0.06);
  const travelDaily = Number(config.travelDaily || 0);
  const workType = "עבודה";

  // מיון משמרות לפי תאריך כדי שהרצף (sequence) יחושב נכון
  const sortedShifts = [...monthlyShifts].sort(
    (a, b) => parseDateLocal(a.date) - parseDateLocal(b.date),
  );

  let sicknessPay = 0;
  const nextSickDay = sickDayCounter();
  let workGross = 0;
  let travelMonthly = 0;

  sortedShifts.forEach((shift) => {
    if (shift.type === "מחלה") {
      const hours = Number(shift.totalHours || 0);
      sicknessPay += hours * hourlyRate * sickPayFraction(nextSickDay(shift));
    } else {
      // shift.earned already contains the daily travel; travel is counted
      // separately below, so take it out of the work pay.
      const shiftTravel = shift.type === workType ? travelDaily : 0;
      workGross += Number(shift.earned || 0) - shiftTravel;
      travelMonthly += shiftTravel;
    }
  });

  if (projection) {
    workGross += Math.max(0, Number(projection.extraWorkGross || 0));
    travelMonthly += Math.max(0, Number(projection.extraWorkShifts || 0)) * travelDaily;
  }

  // A fixed monthly travel allowance (e.g. bus pass) replaces the daily one.
  // An hourly job pays it only in a month with at least one work shift
  // (logged or forecast); a global job pays it every month with the salary.
  const travelFixed = Number(config.travelMonthlyFixed || 0);
  const hasWorkShift =
    sortedShifts.some((s) => s.type === workType) ||
    Number(projection?.extraWorkShifts || 0) > 0;
  if (travelFixed > 0) travelMonthly = isGlobal || hasWorkShift ? travelFixed : 0;

  let globalInfo = null;
  if (isGlobal) {
    globalInfo = computeGlobalGross(sortedShifts, config);
    workGross = globalInfo.workGross;
    sicknessPay = 0; // already inside the global salary
  }

  // Salary for pension/social contributions (travel is not pensionable).
  const grossForTax = workGross + sicknessPay;
  // Named bonuses paid with this month's salary (legacy fixed bonus too).
  const monthBonuses = getMonthBonuses(config, monthKey);
  const legacyBonus = Math.max(0, Number(config.monthlyBonus || 0));
  if (legacyBonus > 0) {
    monthBonuses.push({ id: "legacy", name: t("בונוס חודשי"), amount: legacyBonus, everyMonth: true });
  }
  const monthlyBonus = monthBonuses.reduce((sum, b) => sum + b.amount, 0);
  // Travel allowance and bonus are taxable income and subject to national
  // insurance (but not to pension contributions).
  const taxableGross = grossForTax + travelMonthly + monthlyBonus;

  const pensionEmployee = grossForTax * pensionRate;
  const pensionEmployer = grossForTax * 0.065;
  const severanceEmployer = grossForTax * 0.06;
  // Extra funds the worker defines (קרן השתלמות, קופת גמל, ...).
  // Employee share is deducted from net. For a study fund, the employer
  // share on salary above the ceiling is taxable income.
  const extraFunds = getExtraFunds(config).map((f) => {
    const employee = grossForTax * f.employeeRate;
    const employer = grossForTax * f.employerRate;
    const taxableBenefit =
      f.kind === "studyFund"
        ? Math.max(0, grossForTax - STUDY_FUND_SALARY_CEILING) * f.employerRate
        : 0;
    return { ...f, employee, employer, taxableBenefit };
  });
  const extraEmployeeTotal = extraFunds.reduce((sum, f) => sum + f.employee, 0);
  const extraEmployerTotal = extraFunds.reduce((sum, f) => sum + f.employer, 0);
  const extraTaxableBenefit = extraFunds.reduce((sum, f) => sum + f.taxableBenefit, 0);

  const taxable = Math.max(0, taxableGross + extraTaxableBenefit);
  const brackets = INCOME_TAX_BRACKETS;

  let totalTax = 0;
  let prevLimit = 0;
  let currentBracketIndex = 0;

  for (let i = 0; i < brackets.length; i++) {
    const b = brackets[i];
    if (taxable > prevLimit) {
      const amountInBracket = Math.min(taxable, b.limit) - prevLimit;
      totalTax += amountInBracket * b.rate;
      prevLimit = b.limit;
      if (taxable >= b.limit) currentBracketIndex = i + 1;
    } else {
      break;
    }
  }

  // Credits: נקודות זיכוי + 35% credit on the employee pension contribution
  const pensionCreditBase = Math.min(
    pensionEmployee,
    Math.min(grossForTax, PENSION_CREDIT_SALARY_CAP) * PENSION_CREDIT_MAX_RATE,
  );
  const pensionCredit = pensionCreditBase * PENSION_CREDIT_RATE;

  // An additional job is taxed at a flat rate and gets no credit points;
  // those are used at the main job.
  const taxMode = getTaxMode(config, monthKey);
  const coordinationPrior =
    taxMode.threshold > 0
      ? Number.isFinite(config.coordinationPriorTaxable)
        ? config.coordinationPriorTaxable
        : coordinationPriorTaxable(config, monthKey)
      : 0;
  if (taxMode.mode !== "regular") totalTax = flatModeTax(taxable, taxMode, coordinationPrior);
  const creditPointsUsed = taxMode.mode === "regular" ? creditPoints : 0;
  const taxAfterCredits = Math.max(
    0,
    totalTax - creditPointsUsed * CREDIT_POINT_VALUE - pensionCredit,
  );

  // ביטוח לאומי ומס בריאות
  const niBase = Math.min(taxableGross, NI_MAX_INCOME);
  const reducedPart = Math.min(niBase, NI_REDUCED_THRESHOLD);
  const fullPart = Math.max(0, niBase - NI_REDUCED_THRESHOLD);
  const nationalInsurance =
    reducedPart * NI_RATES.reduced.nationalInsurance +
    fullPart * NI_RATES.full.nationalInsurance;
  const healthTax =
    reducedPart * NI_RATES.reduced.health + fullPart * NI_RATES.full.health;
  const social = nationalInsurance + healthTax;

  const net = Math.round(
    grossForTax -
      taxAfterCredits -
      social -
      pensionEmployee -
      extraEmployeeTotal +
      travelMonthly +
      monthlyBonus,
  );

  // Night hours and contract minimums (shown for global jobs).
  const night = summarizeNightHours(sortedShifts);
  const minimums = getContractMinimums(config);
  // Vacation and sick days count toward the contract as work days.
  const contractHours = sumContractHours(sortedShifts);

  return {
    net,
    gross: Math.round(grossForTax + travelMonthly),
    tax: Math.round(taxAfterCredits),
    social: Math.round(social),
    nationalInsurance: Math.round(nationalInsurance),
    healthTax: Math.round(healthTax),
    pensionCredit: Math.round(pensionCredit),
    pensionEmployee: Math.round(pensionEmployee),
    pensionEmployer: Math.round(pensionEmployer),
    extraFunds: extraFunds.map((f) => ({
      id: f.id,
      name: f.name,
      employeeRate: f.employeeRate,
      employerRate: f.employerRate,
      employee: Math.round(f.employee),
      employer: Math.round(f.employer),
    })),
    extraEmployeeTotal: Math.round(extraEmployeeTotal),
    extraEmployerTotal: Math.round(extraEmployerTotal),
    severanceEmployer: Math.round(severanceEmployer),
    sicknessPay: Math.round(isGlobal ? globalInfo.sicknessPay : sicknessPay),
    monthlyBonus: Math.round(monthlyBonus),
    monthBonuses: monthBonuses.map((b) => ({ ...b, amount: Math.round(b.amount) })),
    taxMode: taxMode.mode,
    flatTaxRate: taxMode.rate,
    coordinationThreshold: taxMode.threshold ?? null,
    coordinationAboveRate: taxMode.aboveRate ?? null,
    coordinationStartMonth: taxMode.threshold > 0 ? coordinationStartMonth(config) : null,
    // Taxable income counted toward the threshold before / including this month.
    coordinationPrior: Math.round(coordinationPrior),
    coordinationUsed: Math.round(coordinationPrior + (taxMode.threshold > 0 ? taxable : 0)),
    creditPointsUsed,
    isGlobal,
    baseSalary: isGlobal ? Math.round(globalInfo.baseSalary) : null,
    sickDeduction: isGlobal ? Math.round(globalInfo.sickDeduction) : 0,
    globalOvertimePay: isGlobal ? Math.round(globalInfo.overtimePay) : 0,
    travel: Math.round(travelMonthly),
    totalHours: sortedShifts
      .filter((s) => s.type === "עבודה" || s.type === "שבת")
      .reduce((sum, s) => sum + Number(s.totalHours || 0), 0)
      .toFixed(1),
    nightHours: Number(night.nightHours.toFixed(2)),
    nightShiftCount: night.nightShiftCount,
    contractHours: Number(contractHours.toFixed(2)),
    contractMinimums: minimums,
    monthlyMinimum: compareToMinimum(contractHours, minimums.monthly),
    shiftCount: sortedShifts.filter((s) => s.type === "עבודה" || s.type === "שבת").length,
    taxInfo: {
      taxable,
      currentBracketIndex,
      nextBracketLimit: brackets[currentBracketIndex]?.limit || null,
      brackets,
    },
  };
};

/**
 * Forecast of the net salary at the end of the current salary month.
 *
 * Past salary months, and global salaries (fixed), return the actual net.
 * For the current month of an hourly job:
 *  - the pace is the work pay (without travel) of the work and Shabbat shifts
 *    up to today, divided by the days elapsed in the cycle;
 *  - days after today that already have an entry are taken as entered;
 *  - only the remaining days without an entry are filled at that pace;
 *  - the net is then computed again on the whole month, so tax brackets,
 *    credit points, bonuses and a fixed travel allowance are not multiplied.
 * Sick and vacation days are counted as entered, never extrapolated.
 *
 * @param currentStats calculateNetSalary() of the month's shifts.
 * @param targetDate the salary month being viewed.
 * @param allShifts the month's shifts (with .earned). Without them the old
 *   linear estimate (net × cycle days ÷ days elapsed) is used.
 * @param config the job's config.
 */
export const predictEOM = (currentStats, targetDate = new Date(), allShifts = null, config = {}, now = new Date()) => {
  // A global salary is fixed, so there is nothing to extrapolate.
  if (currentStats.isGlobal) return currentStats.net;
  if (currentStats.shiftCount === 0) return 0;

  // Older callers passed the cycle start day as a number.
  const cycleConfig =
    typeof config === "number" || typeof config === "string"
      ? { salaryStartDay: config }
      : config || {};

  // The salary month today falls in, and its real length (28–31 days for an
  // end-of-month cycle).
  const current = getSalaryMonthOf(cycleConfig, new Date(now.getFullYear(), now.getMonth(), now.getDate()));
  const { start: cycleStart, end: cycleEnd } = getSalaryCycleRange(cycleConfig, current.month, current.year);

  // Only the current salary month is forecast; past months are already final.
  const isCurrentPeriod =
    targetDate.getFullYear() === current.year &&
    targetDate.getMonth() === current.month;

  if (!isCurrentPeriod) return currentStats.net;

  const MS_PER_DAY = 1000 * 60 * 60 * 24;
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysElapsed = Math.round((todayMidnight - cycleStart) / MS_PER_DAY) + 1;
  const cycleDays = Math.round((cycleEnd - cycleStart) / MS_PER_DAY) + 1;
  const remainingDays = Math.max(cycleDays - daysElapsed, 0);

  if (daysElapsed <= 0 || remainingDays === 0) return currentStats.net;

  if (!allShifts || allShifts.length === 0) {
    return Math.round(currentStats.net * (cycleDays / daysElapsed));
  }

  const travelDaily = Number(cycleConfig.travelDaily || 0);
  let pastWorkPay = 0;
  let pastWorkShifts = 0;
  let pastTravelDays = 0;
  const enteredFutureDays = new Set();
  allShifts.forEach((s) => {
    if (!s.date) return;
    const d = parseDateLocal(s.date);
    if (d > todayMidnight) {
      if (d <= cycleEnd) enteredFutureDays.add(s.date);
      return;
    }
    if (d < cycleStart) return;
    if (s.type === "עבודה" || s.type === "שבת") {
      const travel = s.type === "עבודה" ? travelDaily : 0;
      pastWorkPay += Number(s.earned || 0) - travel;
      pastWorkShifts += 1;
      if (s.type === "עבודה") pastTravelDays += 1;
    }
  });

  const openDays = Math.max(remainingDays - enteredFutureDays.size, 0);
  if (openDays === 0 || pastWorkShifts === 0) return currentStats.net;

  const projected = calculateNetSalary(allShifts, cycleConfig, monthKeyOf(targetDate), {
    extraWorkGross: (pastWorkPay / daysElapsed) * openDays,
    extraWorkShifts: (pastTravelDays / daysElapsed) * openDays,
  });
  return Math.max(projected.net, currentStats.net);
};
