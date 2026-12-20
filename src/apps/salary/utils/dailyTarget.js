/**
 * Daily hours target (יעד שעות יומי) for a global job with contract minimums.
 *
 * The worker picks the weekdays they work (`workDays`, 0 = Sunday ... 6 =
 * Saturday). Each day the app works out how many hours are still missing to
 * reach the contract minimum and spreads them over the work days that are
 * left, today included:
 *
 *   monthly: (monthly minimum - hours worked this salary cycle before today)
 *            / work days left in the cycle (today to the cycle's last day)
 *   weekly:  (weekly minimum - hours worked this week before today)
 *            / work days left in the week (today to Saturday)
 *
 * When both minimums are set, today's target is the larger of the two, so
 * that working it every day meets both. Today's own shift is not counted as
 * already worked, because the clock replaces it when the shift ends.
 *
 * Vacation and sick days count toward the contract as work days: their
 * hours are counted as worked, also when logged ahead (planned vacation),
 * and a work day taken as vacation or sick is not a day left to work.
 */
import { parseDateLocal, formatDateLocal } from "./shiftFilters.js";
import { getSalaryMonthOf, getSalaryCycleRange } from "./salaryCycle.js";
import { getContractMinimums, contractHoursOf, isLeaveShift } from "./workHours.js";
import { isGlobalWorker } from "./employment.js";

// Israel's usual work week: Sunday to Thursday.
export const DEFAULT_WORK_DAYS = [0, 1, 2, 3, 4];
export const WEEKDAY_LABELS = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"];

export const getWorkDays = (config) => {
  const days = config?.workDays;
  if (!Array.isArray(days)) return DEFAULT_WORK_DAYS;
  return [...new Set(days.map(Number).filter((d) => d >= 0 && d <= 6))].sort();
};

/** Whether the daily target reminder is on for this job (default: yes). */
export const isDailyTargetReminderOn = (config) =>
  config?.dailyTargetReminder !== false;

const toDate = (d) => (typeof d === "string" ? parseDateLocal(d) : d);
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/**
 * Work days from `from` to `to`, both included.
 * `from` itself always counts when `countFrom` is true (e.g. the worker
 * started a shift today even though today isn't one of their work days).
 */
export const countWorkDays = (workDays, from, to, countFrom = false) => {
  let n = 0;
  for (let d = startOfDay(from); d <= to; d = addDays(d, 1)) {
    const isFrom = d.getTime() === startOfDay(from).getTime();
    if ((isFrom && countFrom) || workDays.includes(d.getDay())) n += 1;
  }
  return n;
};

const datesBetween = (shifts, from, to) => {
  const a = formatDateLocal(from);
  const b = formatDateLocal(to);
  return Object.keys(shifts || {}).filter((date) => date >= a && date <= b);
};

// Contract hours (work, vacation, sick) of shifts dated from `from` to `to`
// (inclusive), YYYY-MM-DD keys.
const hoursBetween = (shifts, from, to) =>
  datesBetween(shifts, from, to).reduce((sum, date) => sum + contractHoursOf(shifts[date]), 0);

/**
 * Vacation and sick days from `from` to `to` logged ahead: their hours, and
 * how many of them fall on a work day (counted in daysLeft otherwise).
 * `from` (today) is skipped when the worker is on shift today.
 */
const leaveAhead = (shifts, workDays, from, to, working) => {
  let hours = 0;
  let workDaysTaken = 0;
  const today = formatDateLocal(from);
  datesBetween(shifts, from, to).forEach((date) => {
    if (!isLeaveShift(shifts[date]) || (working && date === today)) return;
    hours += contractHoursOf(shifts[date]);
    if (workDays.includes(parseDateLocal(date).getDay())) workDaysTaken += 1;
  });
  return { hours, workDaysTaken };
};

const part = (minimum, workedBefore, daysLeft) => {
  const remaining = Math.max(0, minimum - workedBefore);
  return {
    minimum,
    workedBefore,
    remaining,
    daysLeft,
    perDay: remaining <= 0 ? 0 : daysLeft > 0 ? remaining / daysLeft : remaining,
  };
};

/**
 * Today's hours target.
 * @param config job config (global job with minWeeklyHours / minMonthlyHours)
 * @param shifts the job's shifts keyed by date
 * @param today Date or "YYYY-MM-DD" (default: now)
 * @param options.working true when the worker is on shift today, so today
 *   counts as a work day even if it isn't one of their usual days
 * @returns null when the job isn't global or has no minimums, otherwise
 *   { hours, basis: "monthly" | "weekly", monthly, weekly, isWorkDay }
 */
export const computeDailyTarget = (config, shifts, today = new Date(), { working = false } = {}) => {
  if (!isGlobalWorker(config)) return null;
  const mins = getContractMinimums(config);
  if (!mins.monthly && !mins.weekly) return null;

  const day = startOfDay(toDate(today));
  const yesterday = addDays(day, -1);
  const workDays = getWorkDays(config);
  const isWorkDay = workDays.includes(day.getDay());
  const countToday = working || isWorkDay;

  let monthly = null;
  if (mins.monthly) {
    const { month, year } = getSalaryMonthOf(config, day);
    const { start, end } = getSalaryCycleRange(config, month, year);
    const leave = leaveAhead(shifts, workDays, day, end, working);
    monthly = part(
      mins.monthly,
      hoursBetween(shifts, start, yesterday) + leave.hours,
      Math.max(0, countWorkDays(workDays, day, end, countToday) - leave.workDaysTaken),
    );
    monthly.cycleEnd = formatDateLocal(end);
  }

  let weekly = null;
  if (mins.weekly) {
    const weekStart = addDays(day, -day.getDay());
    const weekEnd = addDays(weekStart, 6);
    const leave = leaveAhead(shifts, workDays, day, weekEnd, working);
    weekly = part(
      mins.weekly,
      hoursBetween(shifts, weekStart, yesterday) + leave.hours,
      Math.max(0, countWorkDays(workDays, day, weekEnd, countToday) - leave.workDaysTaken),
    );
  }

  const basis =
    monthly && (!weekly || monthly.perDay >= weekly.perDay) ? "monthly" : "weekly";
  const hours = (basis === "monthly" ? monthly : weekly).perDay;
  return { hours, basis, monthly, weekly, isWorkDay };
};

/** When today's target is reached for a shift that started at `startTime`. */
export const targetReachedAt = (startTime, hours) =>
  new Date(new Date(startTime).getTime() + hours * 3600 * 1000);

const pad = (n) => String(n).padStart(2, "0");
export const formatClock = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** "8:24" style hours:minutes for a number of hours. */
export const formatHoursMinutes = (h) => {
  const total = Math.round((Number(h) || 0) * 60);
  return `${Math.floor(total / 60)}:${pad(total % 60)}`;
};
