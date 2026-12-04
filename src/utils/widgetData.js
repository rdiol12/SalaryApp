/**
 * Data for the iOS home screen widget.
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
 *   jobs        [{ name, net, hours, global }] when there is more than one job
 *   target      { hours, reachAt, met } today's hours target, or null
 *   alert       { hours, at } when the shift reaches the alert hours, or null
 *   actions     [{ title, url }] start/end shift buttons: "סיים משמרת" on a
 *               running shift, else "התחל משמרת" per job (active job first).
 *               The links open the app, which runs them like the app icon's
 *               quick actions (src/hooks/useShiftShortcuts.js).
 */
import { getJobs, getJobConfig, calculateShiftEarned } from "./jobs.js";
import { getFilteredShiftsForMonth, formatDateLocal, HEBREW_MONTHS } from "./shiftFilters.js";
import { getSalaryMonthOf } from "./salaryCycle.js";
import { calculateNetSalary } from "./calculations.js";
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
  return { month, net: stats.net, gross: stats.gross, hours };
};

/**
 * @param fullConfig the stored config with all jobs
 * @param shiftsByJob { [jobId]: { [date]: shift } }
 * @param clockStart Date the running shift started, or null
 * @param now current time
 * @param clockJobId job the running shift belongs to
 */
export function buildWidgetSnapshot(
  fullConfig,
  shiftsByJob,
  clockStart = null,
  now = new Date(),
  clockJobId = null,
) {
  const todayStr = formatDateLocal(now);
  const jobs = getJobs(fullConfig);
  const activeId = fullConfig?.activeJobId;

  let todayHours = 0;
  let monthNet = 0;
  let monthGross = 0;
  let monthHours = 0;
  let monthLabel = HEBREW_MONTHS[now.getMonth()];
  const perJob = [];

  jobs.forEach((job) => {
    const jobConfig = getJobConfig(fullConfig, job.id);
    const shiftsMap = shiftsByJob?.[job.id] || {};
    const today = shiftsMap[todayStr];
    if (today && isWorkShift(today)) todayHours += Number(today.totalHours || 0);

    const m = jobMonth(jobConfig, shiftsMap, now);
    monthNet += m.net;
    monthGross += m.gross;
    monthHours += m.hours;
    if (job.id === activeId) monthLabel = HEBREW_MONTHS[m.month];
    perJob.push({
      name: job.name || "",
      net: Math.round(m.net),
      hours: round2(m.hours),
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
    if (t.hours <= 0) {
      target = { hours: 0, reachAt: null, met: true };
    } else if (t.isWorkDay || clockStart) {
      target = {
        hours: round2(t.hours),
        reachAt: clockStart ? targetReachedAt(clockStart, t.hours).toISOString() : null,
        met: false,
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
    // Short labels: "התחל · ממילא" fits the widget better.
    title: item.title.replace("משמרת · ", "· "),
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
    jobs: perJob.length > 1 ? perJob : [],
    target,
    alert,
    actions,
  };
}
