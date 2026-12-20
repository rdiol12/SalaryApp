/**
 * What the monthly charts draw: pay (or hours) and overtime hours per week,
 * and how many shifts of each type. Pure, shared by both monthly screens.
 * `monthlyShifts` may mix jobs: a shift that carries its own job settings
 * in `_config` uses them for overtime.
 */
import { shiftPayPercent } from "./shiftUtils.js";
import { parseDateLocal } from "./shiftFilters.js";
import { computeTieredBreakdown } from "./overtimeUtils.js";
import { getHourlyRate } from "./employment.js";

export function weeklyChartData(monthlyShifts, config, hoursOnly) {
  const sortedAsc = [...monthlyShifts].sort((a, b) => parseDateLocal(a.date) - parseDateLocal(b.date));
  const weeklyMap = new Map();
  const typeCounts = { עבודה: 0, שבת: 0, מחלה: 0, חופש: 0 };

  sortedAsc.forEach((shift) => {
    const d = parseDateLocal(shift.date);
    const weekStart = new Date(d);
    weekStart.setDate(d.getDate() - d.getDay());
    const key = `${String(weekStart.getMonth() + 1).padStart(2, "0")}/${String(weekStart.getDate()).padStart(2, "0")}`;

    const entry = weeklyMap.get(key) || { earned: 0, overtime: 0 };
    entry.earned += hoursOnly
      ? shift.type === "עבודה" || shift.type === "שבת"
        ? Number(shift.totalHours || 0)
        : 0
      : Number(shift.earned || 0);

    if (shift.type === "עבודה") {
      const shiftConfig = shift._config || config;
      const rate = getHourlyRate(shiftConfig);
      const percent = shiftPayPercent(shift);
      const hours = Number(shift.totalHours || 0);
      const breakdown = computeTieredBreakdown(hours, rate, percent, shiftConfig);
      entry.overtime += breakdown.reduce((sum, b) => (b.multiplier > 1 ? sum + b.hours : sum), 0);
    }

    weeklyMap.set(key, entry);
    if (typeCounts[shift.type] !== undefined) typeCounts[shift.type] += 1;
  });

  const weeklyLabels = Array.from(weeklyMap.keys());
  const weeklyEarned = weeklyLabels.map((k) => Math.round(weeklyMap.get(k).earned));
  const weeklyOvertime = weeklyLabels.map((k) => Number(weeklyMap.get(k).overtime.toFixed(1)));
  return { weeklyLabels, weeklyEarned, weeklyOvertime, typeCounts };
}

/** A chart needs two points: none becomes one empty point, one is drawn twice. */
export const normalizeSeries = (labels, data) => {
  if (labels.length === 0) return { labels: [""], data: [0] };
  if (labels.length === 1) return { labels: [labels[0], ""], data: [data[0], data[0]] };
  return { labels, data };
};
