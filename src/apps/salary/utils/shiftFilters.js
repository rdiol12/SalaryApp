import { t } from "../../../shared/i18n";
import { isDateInSalaryMonth } from "./salaryCycle.js";

export const parseDateLocal = (dateStr) => {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d);
};

export const formatDateLocal = (dateObj) => {
  return `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, "0")}-${String(dateObj.getDate()).padStart(2, "0")}`;
};

/**
 * Day number of a sick day in its sick streak: 1 on the first day, 2 when
 * the day before was also a sick day, and so on (calendar days in a row,
 * across months).
 */
export const sickDayNumber = (shiftsMap, dateStr) => {
  let count = 1;
  const curr = parseDateLocal(dateStr);
  while (true) {
    curr.setDate(curr.getDate() - 1);
    const prev = shiftsMap?.[formatDateLocal(curr)];
    if (prev && prev.type === "מחלה") count++;
    else break;
  }
  return count;
};

/**
 * Share of a day's pay paid for a sick day by Israeli law
 * (דמי מחלה): day 1 nothing, days 2-3 half, day 4 on in full.
 */
export const sickPayFraction = (dayNumber) => {
  if (dayNumber <= 1) return 0;
  if (dayNumber <= 3) return 0.5;
  return 1;
};

/**
 * Get shifts filtered to a specific month's salary cycle.
 * @param {Object} shifts - all shifts keyed by date string
 * @param {Object} config - job config (salary cycle, see salaryCycle.js)
 * @param {number} targetMonth - 0-based month index
 * @param {number} targetYear - full year
 * @param {Function} calculateEarned - function(dateStr, data) => earned amount
 * @returns {Array} sorted array of shift objects with .earned
 */
export const getFilteredShiftsForMonth = (
  shifts,
  config,
  targetMonth,
  targetYear,
  calculateEarned,
) => {
  return Object.keys(shifts)
    .filter((dStr) => isDateInSalaryMonth(config, dStr, targetMonth, targetYear))
    .map((date) => ({
      date,
      ...shifts[date],
      earned: calculateEarned(date, shifts[date]),
      ...(shifts[date]?.type === "מחלה"
        ? { sickDay: sickDayNumber(shifts, date) }
        : {}),
    }))
    .sort((a, b) => parseDateLocal(a.date) - parseDateLocal(b.date));
};

/**
 * Hebrew month names
 */
export const HEBREW_MONTHS = [
  "ינואר",
  "פברואר",
  "מרץ",
  "אפריל",
  "מאי",
  "יוני",
  "יולי",
  "אוגוסט",
  "ספטמבר",
  "אוקטובר",
  "נובמבר",
  "דצמבר",
];

/**
 * Format a month/year label in Hebrew
 */
export const formatMonthLabel = (month, year) => {
  return `${t(HEBREW_MONTHS[month])} ${year}`;
};
