/**
 * Backup and restore of all app data.
 *
 * Everything the app keeps lives only on the phone (AsyncStorage), so a
 * backup file is the only way to move it to a new phone or get it back
 * after the app is deleted.
 *
 * Backup file (version 2):
 *   {
 *     app: "SalaryApp",
 *     version: 2,
 *     timestamp,            // ms, when the backup was made
 *     config,               // full config with jobs[]
 *     jobShifts: { [jobId]: { [date]: shift } },
 *     shifts,               // first job's shifts, so older app builds can read it
 *   }
 *
 * Version 1 files (before several jobs) have only config + shifts; their
 * shifts belong to the first job.
 */
import { MAIN_JOB_ID, getJobs } from "./jobs.js";
import { t } from "../../../shared/i18n";

export const BACKUP_VERSION = 2;
export const LAST_BACKUP_KEY = "last_backup_at";
export const BACKUP_REMINDER_KEY = "backup_reminder_at";

const DAY = 86400000;
// Remind when the last backup is older than this.
export const BACKUP_REMIND_AFTER_DAYS = 30;
// Ask at most once in this many days ("אחר כך").
export const BACKUP_SNOOZE_DAYS = 7;
// With no backup at all, remind once there is this much to lose.
export const BACKUP_MIN_SHIFTS = 5;

const isObject = (v) => !!v && typeof v === "object" && !Array.isArray(v);

export const buildBackup = (fullConfig, shiftsByJob, now = Date.now(), appDbs = null) => ({
  app: "SalaryApp",
  version: BACKUP_VERSION,
  timestamp: now,
  config: fullConfig,
  shifts: shiftsByJob?.[MAIN_JOB_ID] || {},
  jobShifts: shiftsByJob || {},
  // The databases of apps built in SalaryApp ({ <app id>: base64 SQLite }).
  ...(appDbs && Object.keys(appDbs).length ? { appDbs } : {}),
});

const pad = (n) => String(n).padStart(2, "0");

/** salary_backup_2026-12-04_1830.json */
export const backupFileName = (date = new Date()) =>
  `salary_backup_${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate(),
  )}_${pad(date.getHours())}${pad(date.getMinutes())}.json`;

export const countShifts = (jobShifts) =>
  Object.values(jobShifts || {}).reduce(
    (sum, s) => sum + (isObject(s) ? Object.keys(s).length : 0),
    0,
  );

export class BackupError extends Error {}

/**
 * Reads a backup file's text. Returns { config, jobShifts, timestamp,
 * jobCount, shiftCount } or throws BackupError with a Hebrew message.
 */
export const parseBackup = (text) => {
  let data;
  try {
    data = typeof text === "string" ? JSON.parse(text) : text;
  } catch (e) {
    throw new BackupError(t("הקובץ אינו קובץ JSON תקין"));
  }
  if (!isObject(data) || !isObject(data.config)) {
    throw new BackupError(t("הקובץ אינו קובץ גיבוי של SalaryApp"));
  }

  let jobShifts;
  if (isObject(data.jobShifts)) jobShifts = data.jobShifts;
  else if (isObject(data.shifts)) jobShifts = { [MAIN_JOB_ID]: data.shifts };
  else throw new BackupError(t("בקובץ הגיבוי אין משמרות"));

  // One shift map for each job in the backed-up config (empty when the file
  // has none), so a restore replaces every job's shifts.
  const jobs = getJobs(data.config);
  const ids = jobs.length ? jobs.map((j) => j.id) : [MAIN_JOB_ID];
  jobShifts = Object.fromEntries(
    ids.map((id) => [id, isObject(jobShifts[id]) ? jobShifts[id] : {}]),
  );

  const timestamp = Number(data.timestamp);
  return {
    config: data.config,
    jobShifts,
    timestamp: Number.isFinite(timestamp) && timestamp > 0 ? timestamp : null,
    jobCount: jobs.length || 1,
    shiftCount: countShifts(jobShifts),
    appDbs: isObject(data.appDbs)
      ? Object.fromEntries(Object.entries(data.appDbs).filter(([id, v]) => /^[\w-]+$/.test(id) && typeof v === "string"))
      : null,
  };
};

/** Jobs that are on the phone now but not in the backup. */
export const jobsMissingFromBackup = (currentConfig, backupConfig) => {
  const kept = new Set(
    getJobs(backupConfig).length
      ? getJobs(backupConfig).map((j) => j.id)
      : [MAIN_JOB_ID],
  );
  return getJobs(currentConfig)
    .map((j) => j.id)
    .filter((id) => !kept.has(id));
};

const formatDate = (ms) => {
  const d = new Date(ms);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
};

/** Text for the "are you sure" dialog before a restore. */
export const describeBackup = ({ timestamp, jobCount, shiftCount }) => {
  const parts = [];
  if (timestamp) parts.push(t("גיבוי מתאריך {0}", formatDate(timestamp)));
  parts.push(t("{0} משמרות", shiftCount));
  if (jobCount > 1) parts.push(t("{0} עבודות", jobCount));
  return parts.join(", ");
};

export const describeLastBackup = (lastAt, now = Date.now()) => {
  if (!lastAt) return t("עוד לא נעשה גיבוי");
  const days = Math.floor((now - lastAt) / DAY);
  const when =
    days <= 0 ? t("היום") : days === 1 ? t("אתמול") : t("לפני {0} ימים", days);
  return t("גיבוי אחרון: {0} ({1})", when, formatDate(lastAt));
};

/**
 * Whether to ask the person to back up now.
 * lastBackupAt / lastReminderAt: ms or null.
 */
export const shouldRemindBackup = ({
  lastBackupAt,
  lastReminderAt,
  shiftCount,
  now = Date.now(),
}) => {
  if (!shiftCount) return false;
  if (lastReminderAt && now - lastReminderAt < BACKUP_SNOOZE_DAYS * DAY)
    return false;
  if (!lastBackupAt) return shiftCount >= BACKUP_MIN_SHIFTS;
  return now - lastBackupAt >= BACKUP_REMIND_AFTER_DAYS * DAY;
};
