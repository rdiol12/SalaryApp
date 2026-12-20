import { t } from "../../../shared/i18n";
import { parseDateLocal, HEBREW_MONTHS } from "./shiftFilters.js";
import { calculateNetSalary } from "./calculations.js";
import { getSalaryMonthOf } from "./salaryCycle.js";

/**
 * A year's shifts summed up per salary month, with the year's totals and
 * its best month. One pass over the shifts into 12 buckets. Pure.
 */
export function computeYearlyStats(shifts, config, selectedYear, calculateEarned) {
  // 1. Initialize buckets for 12 months
  const buckets = Array.from({ length: 12 }, () => []);

  // 2. Distribute shifts into buckets in one pass
  Object.keys(shifts || {}).forEach((dStr) => {
    const shiftData = {
      date: dStr,
      ...shifts[dStr],
      earned: calculateEarned(dStr, shifts[dStr]),
    };

    // The salary month this shift is paid in (see salaryCycle.js).
    const { month: salaryMonth, year: salaryYear } = getSalaryMonthOf(config, dStr);
    if (salaryYear === selectedYear) {
      buckets[salaryMonth].push(shiftData);
    }
  });

  // 3. Calculate summaries for each bucket
  let yearlyNet = 0;
  let yearlyGross = 0;
  let yearlyHours = 0;
  let yearlyCount = 0;
  let best = null;

  const monthlySummaries = buckets.map((monthShifts, idx) => {
    if (monthShifts.length === 0) {
      return {
        month: idx,
        year: selectedYear,
        label: t(HEBREW_MONTHS[idx]),
        net: 0,
        gross: 0,
        hours: 0,
        shiftCount: 0,
        tax: 0,
      };
    }

    // Sort shifts by date descending
    monthShifts.sort(
      (a, b) => parseDateLocal(b.date) - parseDateLocal(a.date),
    );

    const stats = calculateNetSalary(
      monthShifts,
      config,
      `${selectedYear}-${String(idx + 1).padStart(2, "0")}`,
    );
    const summary = {
      month: idx,
      year: selectedYear,
      label: t(HEBREW_MONTHS[idx]),
      net: stats.net,
      gross: stats.gross,
      hours: parseFloat(stats.totalHours),
      shiftCount: stats.shiftCount,
      tax: stats.tax,
    };

    yearlyNet += stats.net;
    yearlyGross += stats.gross;
    yearlyHours += parseFloat(stats.totalHours);
    yearlyCount += stats.shiftCount;

    if (!best || stats.net > best.net) {
      best = summary;
    }

    return summary;
  });

  return {
    monthlySummaries,
    yearlyTotals: {
      net: yearlyNet,
      gross: yearlyGross,
      hours: yearlyHours,
      count: yearlyCount,
    },
    bestMonth: best,
  };
}
