/**
 * Annual tax refund estimate (החזר מס שנתי).
 *
 * Each employer withholds income tax as if its job stood alone: the main job
 * uses monthly brackets and credit points, an additional job without a tax
 * coordination is withheld at a flat 47%. The real liability is computed once
 * a year on the combined income, with annual brackets and credit points. With
 * two jobs the withheld tax is usually higher than the liability, and the
 * difference can be claimed back (דוח 135).
 *
 * The estimate covers the salary months of the tax year (January to
 * December) that the app has data for: from the first month with a shift in
 * any job, up to December for a past year or the current month for this one.
 * Brackets and credit points are scaled to those months.
 */
import { getFilteredShiftsForMonth } from "./shiftFilters.js";
import { calculateNetSalary } from "./calculations.js";
import { getJobs, getJobConfig, calculateShiftEarned } from "./jobs.js";
import {
  INCOME_TAX_BRACKETS,
  CREDIT_POINT_VALUE,
  PENSION_CREDIT_RATE,
  PENSION_CREDIT_MAX_RATE,
  PENSION_CREDIT_SALARY_CAP,
} from "../constants/israeliTax.js";

/** Income tax on `income` with the monthly brackets scaled to `months`. */
export const bracketTax = (income, months = 12) => {
  let tax = 0;
  let prev = 0;
  for (const b of INCOME_TAX_BRACKETS) {
    const limit = b.limit * months;
    if (income <= prev) break;
    tax += (Math.min(income, limit) - prev) * b.rate;
    prev = limit;
  }
  return tax;
};

const monthKey = (year, month) => `${year}-${String(month + 1).padStart(2, "0")}`;

/**
 * @param {Object} config full (multi-job) config
 * @param {Object} shiftsByJob { [jobId]: { [date]: shift } }
 * @param {number} year tax year
 * @param {Date} now today (the current year is counted up to this month)
 */
export const estimateAnnualTaxRefund = (config, shiftsByJob, year, now = new Date()) => {
  const jobs = getJobs(config);
  const lastMonth =
    year < now.getFullYear() ? 11 : year === now.getFullYear() ? now.getMonth() : -1;

  // Per-month stats of every job.
  const perJob = jobs.map((job) => {
    const jobConfig = getJobConfig(config, job.id);
    const shiftsMap = shiftsByJob?.[job.id] || {};
    const months = [];
    for (let m = 0; m <= lastMonth; m++) {
      const shifts = getFilteredShiftsForMonth(shiftsMap, jobConfig, m, year, (d, s) =>
        calculateShiftEarned(d, s, jobConfig, shiftsMap),
      );
      months.push(shifts.length ? calculateNetSalary(shifts, jobConfig, monthKey(year, m)) : null);
    }
    return { job, months };
  });

  const firstMonth = (() => {
    for (let m = 0; m <= lastMonth; m++) {
      if (perJob.some((j) => j.months[m])) return m;
    }
    return null;
  })();

  if (firstMonth === null) {
    return { year, hasData: false, months: 0, firstMonth: null, lastMonth, jobs: [] };
  }
  const monthsCounted = lastMonth - firstMonth + 1;

  const jobTotals = perJob.map(({ job, months }) => {
    const t = { gross: 0, taxable: 0, withheld: 0, pensionEmployee: 0, pensionSalary: 0, monthsWorked: 0 };
    months.forEach((s) => {
      if (!s) return;
      t.monthsWorked++;
      t.gross += s.gross + s.monthlyBonus;
      t.taxable += s.taxInfo.taxable;
      t.withheld += s.tax;
      t.pensionEmployee += s.pensionEmployee;
      t.pensionSalary += s.gross - s.travel;
    });
    return {
      id: job.id,
      name: job.name,
      isPrimary: !!job.isPrimary,
      taxMode: months.find(Boolean)?.taxMode || (job.isPrimary ? "regular" : "secondary"),
      ...t,
    };
  });

  const sum = (k) => jobTotals.reduce((total, j) => total + j[k], 0);
  const taxable = sum("taxable");
  const withheld = sum("withheld");

  const creditPoints = Number(config.creditPoints || 2.25);
  const taxBeforeCredits = bracketTax(taxable, monthsCounted);
  const creditPointsValue = creditPoints * CREDIT_POINT_VALUE * monthsCounted;
  // 35% credit on employee pension contributions, up to 7% of the salary
  // (capped at the insured-salary ceiling), on the combined salaries.
  const pensionCredit =
    Math.min(
      sum("pensionEmployee"),
      Math.min(sum("pensionSalary"), PENSION_CREDIT_SALARY_CAP * monthsCounted) *
        PENSION_CREDIT_MAX_RATE,
    ) * PENSION_CREDIT_RATE;
  const liability = Math.max(0, taxBeforeCredits - creditPointsValue - pensionCredit);
  const refund = withheld - liability;

  return {
    year,
    hasData: true,
    firstMonth,
    lastMonth,
    months: monthsCounted,
    isPartialYear: monthsCounted < 12,
    jobs: jobTotals.map((j) => ({
      ...j,
      gross: Math.round(j.gross),
      taxable: Math.round(j.taxable),
      withheld: Math.round(j.withheld),
    })),
    gross: Math.round(sum("gross")),
    taxable: Math.round(taxable),
    withheld: Math.round(withheld),
    creditPoints,
    taxBeforeCredits: Math.round(taxBeforeCredits),
    creditPointsValue: Math.round(creditPointsValue),
    pensionCredit: Math.round(pensionCredit),
    liability: Math.round(liability),
    refund: Math.round(refund),
  };
};
