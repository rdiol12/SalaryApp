/**
 * The week around a day: hours, pay, overtime, shift types and days, as the
 * calendar's weekly summary shows it. Pure (theme gives the type colors).
 */
import { shiftPayPercent } from "./shiftUtils.js";
import { formatDateLocal, parseDateLocal } from "./shiftFilters.js";
import { computeTieredBreakdown, getTypeColor } from "./overtimeUtils.js";
import { getHourlyRate } from "./employment.js";
import { shiftNightHours, countsTowardContract } from "./workHours.js";
import { t } from "../../../shared/i18n";

export function getWeekSummary(selectedDate, shifts, config, calculateEarned, theme) {
  const base = selectedDate ? parseDateLocal(selectedDate) : new Date();
  const start = new Date(base);
  start.setDate(base.getDate() - base.getDay());
  const end = new Date(start);
  end.setDate(start.getDate() + 6);

  let totalHours = 0;
  let totalEarned = 0;
  let shiftCount = 0;
  let overtimeHours = 0;
  let overtimeExtra = 0;
  let breakDeducted = 0;
  let workHours = 0;
  let nightHours = 0;
  const typeCounts = {};
  const days = [];

  const DAY_NAMES = [t("א׳"), t("ב׳"), t("ג׳"), t("ד׳"), t("ה׳"), t("ו׳"), t("ש׳")];

  for (let i = 0; i < 7; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const key = formatDateLocal(d);
    if (shifts[key]) {
      shiftCount += 1;
      const shift = shifts[key];
      const shiftHours = Number(shift.totalHours || 0);
      totalHours += shiftHours;
      if (countsTowardContract(shift)) workHours += shiftHours;
      nightHours += shiftNightHours(shift);
      totalEarned += calculateEarned(key, shift);

      typeCounts[shift.type] = (typeCounts[shift.type] || 0) + 1;

      days.push({
        date: key,
        shortDate: `${DAY_NAMES[d.getDay()]} ${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}`,
        type: shift.type,
        hours: shiftHours.toFixed(1),
        color: getTypeColor(shift.type, theme),
      });

      if (shift.type === "\u05E2\u05D1\u05D5\u05D3\u05D4") {
        let hours = shiftHours;
        if (config.isBreakDeducted && hours > 6) {
          const deduction = Number(config.breakDeduction || 0);
          hours -= deduction / 60;
          breakDeducted += deduction;
        }
        const rate = getHourlyRate(config);
        const percent = shiftPayPercent(shift, key);
        const breakdown = computeTieredBreakdown(hours, rate, percent, config);
        breakdown.forEach((b) => {
          if (b.multiplier > 1) {
            overtimeHours += b.hours;
            overtimeExtra += b.hours * rate * percent * (b.multiplier - 1);
          }
        });
      }
    }
  }

  const typeBreakdown = Object.entries(typeCounts).map(([type, count]) => ({
    type,
    count,
    color: getTypeColor(type, theme),
  }));

  const dailyAvg = shiftCount > 0
    ? `\u20AA${Math.round(totalEarned / shiftCount)}`
    : "\u20AA0";

  return {
    range: `${String(start.getDate()).padStart(2, "0")}.${String(start.getMonth() + 1).padStart(2, "0")} - ${String(end.getDate()).padStart(2, "0")}.${String(end.getMonth() + 1).padStart(2, "0")}`,
    totalHours: totalHours.toFixed(1),
    totalEarned: Math.round(totalEarned),
    shiftCount,
    overtimeHours: overtimeHours.toFixed(1),
    overtimeExtra: Math.round(overtimeExtra),
    dailyAvg,
    dailyAvgHours: shiftCount > 0 ? (totalHours / shiftCount).toFixed(1) : "0",
    typeBreakdown,
    days,
    breakDeducted,
    workHours,
    nightHours,
  };
}
