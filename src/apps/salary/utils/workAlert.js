import { t } from "../../../shared/i18n";
/**
 * Alert when a running shift reaches a set number of hours (8 by default).
 *
 * Settings live on the person-level config as `workAlert`:
 *   enabled        – turn the alert on
 *   thresholdHours – the hours that trigger the alert (default 8)
 *   leadMinutes    – notify this many minutes before reaching it (0 = exactly at)
 *   repeatMinutes  – remind again every N minutes after it (0 = no reminders)
 *   repeatCount    – how many reminders after the first alert
 *
 * Overtime the boss approved is kept per date (the shift's start date): on an
 * approved day the user gets one notice that they passed the threshold and no
 * reminders to stop.
 */

export const DEFAULT_WORK_ALERT = {
  enabled: false,
  thresholdHours: 8,
  leadMinutes: 0,
  repeatMinutes: 15,
  repeatCount: 3,
};

export const WORK_ALERT_ID_PREFIX = "work-alert-";
// Upper bound on scheduled ids, so cancelling always clears every one.
export const MAX_WORK_ALERTS = 11;

export const OVERTIME_APPROVALS_KEY = "overtime_approvals";

const num = (v, fallback) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};

export function getWorkAlertSettings(config) {
  const s = { ...DEFAULT_WORK_ALERT, ...(config?.workAlert || {}) };
  return {
    enabled: !!s.enabled,
    thresholdHours: num(s.thresholdHours, 8) || 8,
    leadMinutes: num(s.leadMinutes, 0),
    repeatMinutes: num(s.repeatMinutes, 15),
    repeatCount: Math.min(num(s.repeatCount, 3), MAX_WORK_ALERTS - 1),
  };
}

const pad = (n) => String(n).padStart(2, "0");
export const dateKey = (d) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const timeLabel = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

const hoursLabel = (h) => (Number.isInteger(h) ? String(h) : h.toFixed(1));

/** When the running shift reaches the threshold. */
export function thresholdTime(startTime, settings) {
  return new Date(startTime.getTime() + settings.thresholdHours * 3600 * 1000);
}

/**
 * The notifications to schedule for a shift started at `startTime`.
 * Returns [{ id, date, title, body }], only those still in the future.
 */
export function buildWorkAlerts(
  startTime,
  settings,
  approved,
  now = new Date(),
) {
  if (!settings.enabled || !startTime) return [];
  const h = hoursLabel(settings.thresholdHours);
  const reach = thresholdTime(startTime, settings);
  const out = [];

  if (settings.leadMinutes > 0) {
    out.push({
      date: new Date(reach.getTime() - settings.leadMinutes * 60000),
      title: t("עוד {0} דק׳ למשמרת של {1} שעות", settings.leadMinutes, h),
      body: approved
        ? t("שעות נוספות אושרו להיום. {0} שעות ב-{1}.", h, timeLabel(reach))
        : t("המשמרת תגיע ל-{0} שעות ב-{1}.", h, timeLabel(reach)),
    });
  }

  out.push({
    date: reach,
    title: t("הגעת ל-{0} שעות עבודה", h),
    body: approved
      ? t("שעות נוספות אושרו להיום, אפשר להמשיך.")
      : t("לא סומן אישור לשעות נוספות היום. זה הזמן לסיים את המשמרת."),
  });

  if (!approved && settings.repeatMinutes > 0) {
    for (let i = 1; i <= settings.repeatCount; i++) {
      const extra = settings.repeatMinutes * i;
      out.push({
        date: new Date(reach.getTime() + extra * 60000),
        title: t("תזכורת: עברת {0} שעות", h),
        body: t("עברו {0} דק׳ מעבר ל-{1} שעות, בלי אישור לשעות נוספות.", extra, h),
      });
    }
  }

  return out
    .slice(0, MAX_WORK_ALERTS)
    .map((n, i) => ({ ...n, id: `${WORK_ALERT_ID_PREFIX}${i}` }))
    .filter((n) => n.date.getTime() > now.getTime());
}

const atTime = (base, hhmm) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || "").trim());
  if (!m) return null;
  const d = new Date(base);
  d.setHours(Number(m[1]), Number(m[2]), 0, 0);
  return d;
};

/**
 * A work shift entered by hand (keyed "YYYY-MM-DD") that is running now:
 * started today (or last night, for an overnight shift) and its end time
 * has not come yet. Returns { start, end } or null.
 */
export function findOngoingManualShift(shifts, now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterday = new Date(today.getTime() - 86400000);
  for (const day of [today, yesterday]) {
    const s = shifts?.[dateKey(day)];
    if (!s || (s.type && s.type !== "עבודה" && s.type !== "שבת")) continue;
    const start = atTime(day, s.startTime);
    let end = atTime(day, s.endTime);
    if (!start || !end) continue;
    if (end <= start) end = new Date(end.getTime() + 86400000);
    if (start <= now && now < end) return { start, end };
  }
  return null;
}
