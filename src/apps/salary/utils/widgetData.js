/**
 * Data for the home screen widget (iOS: targets/widget, Android:
 * modules/salary-widget/android).
 *
 * The app computes everything here and hands the widget one small JSON
 * snapshot (see modules/salary-widget). The widget only formats it, and
 * counts the running shift on its own clock, so it stays right between
 * app launches.
 *
 * Snapshot (version 1):
 *   date        "YYYY-MM-DD" the snapshot was made for
 *   todayHours  hours of work/Shabbat shifts logged today, all jobs
 *   clockStart  ISO time the running shift started, or null
 *   monthLabel  Hebrew name of the current salary month (active job)
 *   monthNet    estimated net pay of the current salary month, all jobs
 *   monthGross  same, gross
 *   monthHours  hours worked this salary month, all jobs
 *   forecastNet expected net at the end of the salary month, all jobs
 *               (hourly jobs projected, global jobs as they are)
 *   weekHours   hours worked this week (Sunday to today), all jobs
 *   jobs        [{ name, net, hours, today, global }] when there is more than
 *               one job (today: that job's part of todayHours)
 *   target      { hours, reachAt, met, basis, minimum, worked } today's hours
 *               target (basis "weekly"/"monthly": the contract minimum and the
 *               hours worked toward it before today), or null
 *   alert       { hours, at } when the shift reaches the alert hours, or null
 *   actions     [{ title, url }] start/end shift buttons: "סיים משמרת" on a
 *               running shift, else "התחל משמרת" per job (active job first).
 *               The links open the app, which runs them like the app icon's
 *               quick actions (src/apps/salary/hooks/useShiftShortcuts.js).
 */
import { t } from "../../../shared/i18n";
import { getJobs, getJobConfig, calculateShiftEarned } from "./jobs.js";
import { getFilteredShiftsForMonth, formatDateLocal, HEBREW_MONTHS } from "./shiftFilters.js";
import { getSalaryMonthOf } from "./salaryCycle.js";
import { calculateNetSalary, predictEOM } from "./calculations.js";
import { monthKeyOf } from "./bonuses.js";
import { isWorkShift } from "./workHours.js";
import { computeDailyTarget, targetReachedAt } from "./dailyTarget.js";
import { getWorkAlertSettings, thresholdTime } from "./workAlert.js";
import { isGlobalWorker } from "./employment.js";
import { buildShiftShortcuts, shortcutUrl } from "./shiftShortcuts.js";

export const APP_SCHEME = "salarypro";

export const WIDGET_SNAPSHOT_VERSION = 1;

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/** Pay and hours of one job's current salary month. */
const jobMonth = (jobConfig, shiftsMap, today) => {
  const { month, year } = getSalaryMonthOf(jobConfig, today);
  const monthly = getFilteredShiftsForMonth(shiftsMap, jobConfig, month, year, (d, s) =>
    calculateShiftEarned(d, s, jobConfig, shiftsMap),
  );
  const stats = calculateNetSalary(monthly, jobConfig, monthKeyOf(new Date(year, month, 1)));
  const hours = monthly
    .filter(isWorkShift)
    .reduce((sum, s) => sum + Number(s.totalHours || 0), 0);
  let forecast = stats.net;
  try {
    forecast = predictEOM(stats, new Date(year, month, 1), monthly, jobConfig, today);
  } catch {
    // keep the month so far
  }
  return { month, net: stats.net, gross: stats.gross, hours, forecast: Math.max(forecast, stats.net) };
};

/** Work hours from Sunday of this week to today. */
const weekHoursOf = (shiftsMap, today) => {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - today.getDay());
  const from = formatDateLocal(start);
  const to = formatDateLocal(today);
  return Object.entries(shiftsMap || {})
    .filter(([d, s]) => d >= from && d <= to && isWorkShift(s))
    .reduce((sum, [, s]) => sum + Number(s.totalHours || 0), 0);
};

const minutesOf = (hhmm) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(hhmm || ""));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/**
 * While a shift is clocked in, the widget timer counts up from its start plus
 * the hours already worked today. Only a shift that ended before the clock
 * started is "already worked": a shift saved for today that overlaps the
 * running one (a planned 08:00-16:00, or the clocked job's own entry, which
 * the clock merges or replaces on clock-out) would otherwise be added on top
 * and the timer showed 8 hours too many.
 */
export const countsBeforeClock = (shift, jobId, clockStart, clockJobId) => {
  if (!clockStart) return true;
  const start = new Date(clockStart);
  const clockMin = start.getHours() * 60 + start.getMinutes();
  const s = minutesOf(shift.startTime);
  const e = minutesOf(shift.endTime);
  if (s == null || e == null) return clockJobId != null && jobId !== clockJobId;
  if (e < s) return false; // runs past midnight, so it can't have ended yet
  return e <= clockMin;
};

/**
 * The running shift's Live Activity (iOS lock screen / Dynamic Island), from
 * a widget snapshot, or null when no shift is clocked in. Its timer counts
 * today's hours the same way the widget does.
 *
 * @param snapshot buildWidgetSnapshot's result
 * @param jobName the clocked-in job's name ("" when there is one job)
 */
export function buildShiftActivity(snapshot, jobName = "") {
  if (!snapshot?.clockStart) return null;
  const clockStart = new Date(snapshot.clockStart);
  const timerStart = new Date(clockStart.getTime() - (snapshot.todayHours || 0) * 3600000);
  const reachAt = snapshot.target && !snapshot.target.met ? snapshot.target.reachAt : null;
  return {
    jobName: jobName || "",
    timerStart: timerStart.toISOString(),
    clockStart: clockStart.toISOString(),
    targetAt: reachAt || null,
    alertHours: snapshot.alert ? snapshot.alert.hours : null,
    alertAt: snapshot.alert ? snapshot.alert.at : null,
  };
}

/**
 * @param fullConfig the stored config with all jobs
 * @param shiftsByJob { [jobId]: { [date]: shift } }
 * @param clockStart Date the running shift started, or null
 * @param now current time
 * @param clockJobId job the running shift belongs to
 * @param extra.card  a number card the user put on the widget ({ label, value } text)
 */
export function buildWidgetSnapshot(
  fullConfig,
  shiftsByJob,
  clockStart = null,
  now = new Date(),
  clockJobId = null,
  extra = {},
) {
  const todayStr = formatDateLocal(now);
  const jobs = getJobs(fullConfig);
  const activeId = fullConfig?.activeJobId;

  let todayHours = 0;
  let monthNet = 0;
  let monthGross = 0;
  let monthHours = 0;
  let forecastNet = 0;
  let weekHours = 0;
  let monthLabel = t(HEBREW_MONTHS[now.getMonth()]);
  const perJob = [];

  jobs.forEach((job) => {
    const jobConfig = getJobConfig(fullConfig, job.id);
    const shiftsMap = shiftsByJob?.[job.id] || {};
    const today = shiftsMap[todayStr];
    const jobToday =
      today && isWorkShift(today) && countsBeforeClock(today, job.id, clockStart, clockJobId)
        ? Number(today.totalHours || 0)
        : 0;
    todayHours += jobToday;

    const m = jobMonth(jobConfig, shiftsMap, now);
    monthNet += m.net;
    monthGross += m.gross;
    monthHours += m.hours;
    forecastNet += m.forecast;
    weekHours += weekHoursOf(shiftsMap, now);
    if (job.id === activeId) monthLabel = t(HEBREW_MONTHS[m.month]);
    perJob.push({
      name: job.name || "",
      net: Math.round(m.net),
      hours: round2(m.hours),
      today: round2(jobToday),
      global: isGlobalWorker(jobConfig),
    });
  });

  // Today's hours target: the active job first, else the first job that has one.
  const ordered = [...jobs].sort((a, b) => (a.id === activeId ? -1 : b.id === activeId ? 1 : 0));
  let target = null;
  for (const job of ordered) {
    const t = computeDailyTarget(
      getJobConfig(fullConfig, job.id),
      shiftsByJob?.[job.id] || {},
      now,
      { working: !!clockStart },
    );
    if (!t) continue;
    const p = t[t.basis];
    const period = { basis: t.basis, minimum: round2(p.minimum), worked: round2(p.workedBefore) };
    if (t.hours <= 0) {
      target = { hours: 0, reachAt: null, met: true, ...period };
    } else if (t.isWorkDay || clockStart) {
      target = {
        hours: round2(t.hours),
        reachAt: clockStart ? targetReachedAt(clockStart, t.hours).toISOString() : null,
        met: false,
        ...period,
      };
    }
    break;
  }

  let alert = null;
  const alertSettings = getWorkAlertSettings(fullConfig);
  if (clockStart && alertSettings.enabled) {
    alert = {
      hours: alertSettings.thresholdHours,
      at: thresholdTime(new Date(clockStart), alertSettings).toISOString(),
    };
  }

  const actions = buildShiftShortcuts({
    jobs,
    activeJobId: activeId,
    clockedIn: !!clockStart,
    startTime: clockStart ? new Date(clockStart) : null,
    clockJobId,
  }).map((item) => ({
    // Short labels: "התחל · מסעדה" fits the widget better.
    title: item.title.replace(t("משמרת · "), "· "),
    url: shortcutUrl(APP_SCHEME, item),
  }));

  return {
    v: WIDGET_SNAPSHOT_VERSION,
    updatedAt: now.toISOString(),
    date: todayStr,
    todayHours: round2(todayHours),
    clockStart: clockStart ? new Date(clockStart).toISOString() : null,
    monthLabel,
    monthNet: Math.round(monthNet),
    monthGross: Math.round(monthGross),
    monthHours: round2(monthHours),
    forecastNet: Math.round(forecastNet),
    weekHours: round2(weekHours),
    jobs: perJob.length > 1 ? perJob : [],
    target,
    alert,
    actions,
    ...(extra?.card ? { card: { label: String(extra.card.label || ""), value: String(extra.card.value || "") } } : {}),
  };
}
