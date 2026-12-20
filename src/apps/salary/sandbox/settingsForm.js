/**
 * The settings sheet in the sandbox (plan phase 4): the main app keeps the
 * draft being edited and every rule of the old sheet (SettingsModal.js);
 * the sandbox screen (screens/Settings.jsx) only lays it out.
 *
 *   draft = { full, editingJobId }   the whole config (all jobs) being edited
 *   applySettingsOp(draft, op, ctx)   one change from the screen, pure
 *   settingsScreenData(...)           what the screen shows, words included
 *
 * What only the phone can do (Face ID, notification permission, backups,
 * the delete confirm) stays in sandbox/SettingsSheet.js.
 */
import { t, isRTL } from "../../../shared/i18n";
import { darkTheme as T } from "../../../shared/theme.js";
import { calculateNetSalary } from "../utils/calculations.js";
import { getFilteredShiftsForMonth } from "../utils/shiftFilters.js";
import { validateConfig, normalizeConfig } from "../utils/validation.js";
import { monthKeyOf, monthKeyLabel, newBonus } from "../utils/bonuses.js";
import { isEndOfMonthCycle, describeSalaryCycle } from "../utils/salaryCycle.js";
import {
  getJobs,
  getJob,
  getJobConfig,
  applyJobConfig,
  calculateShiftEarned,
  createJob,
} from "../utils/jobs.js";
import { SECONDARY_JOB_TAX_RATE } from "../constants/israeliTax.js";
import {
  EMPLOYMENT_HOURLY,
  EMPLOYMENT_GLOBAL,
  DEFAULT_STANDARD_MONTHLY_HOURS,
  isGlobalWorker,
  isGlobalOvertimeIncluded,
  getHourlyRate,
} from "../utils/employment.js";
import { WEEKDAY_LABELS, getWorkDays, isDailyTargetReminderOn } from "../utils/dailyTarget.js";
import { FUND_PRESETS, newFund } from "../utils/funds.js";
import { getWorkAlertSettings } from "../utils/workAlert.js";
import {
  SHIFT_COLOR_PALETTE,
  getShiftColorLabel,
  upsertShiftColorPreset,
  removeShiftColorPreset,
} from "../utils/shiftColors.js";
import { describeLastBackup } from "../utils/backup.js";
import { SANDBOX_SCREENS, sandboxScreenOn } from "./sandboxScreenList.js";
import { screenColors } from "./screenData.js";

// Titles of the parts the side menu opens on their own.
export const SECTION_TITLES = {
  profile: "פרופיל ומשרות",
  salary: "שכר ושעות נוספות",
  notifications: "התראות",
  display: "תצוגה ונתונים",
};

export const newSettingsDraft = (fullConfig) => ({
  full: fullConfig,
  editingJobId: fullConfig?.activeJobId,
});

const editingJobOf = (draft) => getJob(draft.full, draft.editingJobId);
const jobConfigOf = (full, jobId) => normalizeConfig(getJobConfig(full, jobId));

/**
 * Why each job can't be saved yet, by job id. Every job must be valid before
 * saving, not only the one on screen. Shared with the old sheet.
 */
export function jobErrorsOf(full) {
  const out = {};
  getJobs(full).forEach((j) => {
    if (!j.name || !j.name.trim()) {
      out[j.id] = t("חסר שם לעבודה");
      return;
    }
    if (!j.isPrimary && j.taxCoordination) {
      const rate = Number(j.coordinatedTaxRate);
      if (j.coordinatedTaxRate === "" || !Number.isFinite(rate) || rate < 0 || rate > 50) {
        out[j.id] = t("שיעור מס בתיאום: 0-50%");
        return;
      }
      if (j.coordinationThreshold !== undefined && String(j.coordinationThreshold).trim() !== "") {
        const threshold = Number(j.coordinationThreshold);
        if (!Number.isFinite(threshold) || threshold < 0) {
          out[j.id] = t("סכום התיאום חייב להיות מספר חיובי");
          return;
        }
        // A monthly gross below ₪1,000 is almost surely typed in thousands
        // ("24" for 24,000), which taxes nearly all pay at the higher rate.
        if (threshold > 0 && threshold < 1000) {
          out[j.id] = t("הזן את הסכום המלא בשקלים, למשל 24000 (לא 24)");
          return;
        }
        const above = Number(j.coordinationAboveRate);
        if (
          threshold > 0 &&
          (String(j.coordinationAboveRate ?? "").trim() === "" ||
            !Number.isFinite(above) || above < 0 || above > 50)
        ) {
          out[j.id] = t("שיעור מס מעל הסכום: 0-50%");
          return;
        }
        const startMonth = Number(j.coordinationStartMonth ?? 1);
        if (threshold > 0 && !(Number.isInteger(startMonth) && startMonth >= 1 && startMonth <= 12)) {
          out[j.id] = t("חודש תחילת התיאום: 1-12");
          return;
        }
      }
    }
    const errs = validateConfig(jobConfigOf(full, j.id));
    if (Object.keys(errs).length > 0) out[j.id] = t("יש שדות לא תקינים בהגדרות של עבודה זו");
  });
  return out;
}

/** Whether the draft can be saved, with the errors of the job on screen. */
export function settingsChecks(draft) {
  const job = editingJobOf(draft);
  const config = jobConfigOf(draft.full, job?.id);
  const errors = validateConfig(config);
  const jobErrors = jobErrorsOf(draft.full);
  return {
    job,
    config,
    errors,
    jobErrors,
    canSave: Object.keys(errors).length === 0 && Object.keys(jobErrors).length === 0,
  };
}

// --- Changes -------------------------------------------------------------

const patchJobConfig = (draft, patch) => {
  const jobId = editingJobOf(draft)?.id;
  return {
    ...draft,
    full: applyJobConfig(draft.full, { ...jobConfigOf(draft.full, jobId), ...patch }, jobId),
  };
};

const setJobs = (draft, jobs, editingJobId = draft.editingJobId) => ({
  ...draft,
  full: { ...draft.full, jobs },
  editingJobId,
});

const DEFAULT_VIEWS = ["calendar", "list", "stats", "yearly"];

/**
 * One change from the screen. Returns the new draft (the same one when
 * nothing changes). ctx.displayDate is the month on screen (new bonuses).
 */
export function applySettingsOp(draft, spec = {}, ctx = {}) {
  const { op, value } = spec;
  const config = jobConfigOf(draft.full, editingJobOf(draft)?.id);
  const jobs = getJobs(draft.full);
  const list = (key) => (Array.isArray(config[key]) ? config[key] : []);
  switch (op) {
    case "field": {
      // Shown in percent, kept as a fraction.
      if (spec.key === "pensionRate") return patchJobConfig(draft, { pensionRate: Number(value) / 100 });
      return patchJobConfig(draft, { [spec.key]: value });
    }
    case "cycle":
      return patchJobConfig(
        draft,
        spec.mode === "month"
          ? { salaryCycleEndOfMonth: true, salaryStartDay: "1", salaryEndDay: "31" }
          : { salaryCycleEndOfMonth: false, salaryStartDay: "25", salaryEndDay: "24" },
      );
    case "cycleDay": {
      // The cycle ends the day before the next one starts.
      const v = String(value ?? "");
      const n = parseInt(v, 10);
      const ok = Number.isInteger(n) && n >= 1 && n <= 31;
      if (spec.key === "salaryStartDay")
        return patchJobConfig(draft, { salaryStartDay: v, ...(ok ? { salaryEndDay: String(n === 1 ? 31 : n - 1) } : {}) });
      return patchJobConfig(draft, { salaryEndDay: v, ...(ok ? { salaryStartDay: String(n === 31 ? 1 : n + 1) } : {}) });
    }
    case "workDay": {
      const current = getWorkDays(config);
      const day = Number(spec.day);
      const next = current.includes(day) ? current.filter((d) => d !== day) : [...current, day].sort();
      return patchJobConfig(draft, { workDays: next });
    }
    case "tier": {
      const tiers = [...list("overtimeTiers")];
      if (!tiers[spec.index]) return draft;
      const v = String(value ?? "");
      const parsed =
        spec.field === "to" ? (v === "" ? null : Number(v))
          : spec.field === "multiplier" ? (v === "" ? "" : Number(v) / 100)
            : v === "" ? "" : Number(v);
      tiers[spec.index] = { ...tiers[spec.index], [spec.field]: parsed };
      return patchJobConfig(draft, { overtimeTiers: tiers });
    }
    case "tierAdd": {
      const tiers = [...list("overtimeTiers")];
      const last = tiers[tiers.length - 1] || { from: 0, to: 8, multiplier: 1 };
      const lastTo = last.to === null || last.to === "" ? null : Number(last.to);
      const nextFrom = Number.isFinite(lastTo) ? lastTo : Number(last.from || 0) + 1;
      if (lastTo === null && tiers.length) tiers[tiers.length - 1] = { ...last, to: nextFrom };
      tiers.push({ from: nextFrom, to: null, multiplier: 1.25 });
      return patchJobConfig(draft, { overtimeTiers: tiers });
    }
    case "tierRemove": {
      const tiers = [...list("overtimeTiers")];
      if (tiers.length <= 1) return draft;
      tiers.splice(spec.index, 1);
      // The new last range runs to the end.
      if (tiers[tiers.length - 1].to !== null) tiers[tiers.length - 1] = { ...tiers[tiers.length - 1], to: null };
      return patchJobConfig(draft, { overtimeTiers: tiers });
    }
    case "bonus":
      return patchJobConfig(draft, { bonuses: list("bonuses").map((b) => (b.id === spec.id ? { ...b, [spec.field]: value } : b)) });
    case "bonusAdd":
      return patchJobConfig(draft, { bonuses: [...list("bonuses"), newBonus({ month: monthKeyOf(ctx.displayDate || new Date()) })] });
    case "bonusRemove":
      return patchJobConfig(draft, { bonuses: list("bonuses").filter((b) => b.id !== spec.id) });
    case "fund":
      return patchJobConfig(draft, { extraFunds: list("extraFunds").map((f) => (f.id === spec.id ? { ...f, [spec.field]: value } : f)) });
    case "fundAdd": {
      const preset = FUND_PRESETS.find((p) => p.name === spec.preset);
      return patchJobConfig(draft, { extraFunds: [...list("extraFunds"), newFund(preset)] });
    }
    case "fundRemove":
      return patchJobConfig(draft, { extraFunds: list("extraFunds").filter((f) => f.id !== spec.id) });
    case "preset": {
      const presets = [...(config.presets || [])];
      if (!presets[spec.index]) return draft;
      presets[spec.index] = { ...presets[spec.index], [spec.field]: value };
      return patchJobConfig(draft, { presets });
    }
    case "presetAdd":
      return patchJobConfig(draft, { presets: [...(config.presets || []), { label: t("חדש"), start: "08:00", end: "16:00" }] });
    case "presetRemove":
      return patchJobConfig(draft, { presets: (config.presets || []).filter((_, i) => i !== spec.index) });
    case "workAlert":
      return patchJobConfig(draft, { workAlert: { ...getWorkAlertSettings(config), [spec.field]: value } });
    case "module": {
      const enabledModules = config.enabledModules || {};
      const current = { ...enabledModules, [spec.key]: !enabledModules[spec.key] };
      // At least one stays on.
      if (Object.values(current).filter(Boolean).length === 0) return draft;
      const patch = { enabledModules: current };
      const defaultView = config.defaultView || "calendar";
      if (spec.key === defaultView && !current[spec.key]) {
        const first = DEFAULT_VIEWS.find((v) => current[v]);
        if (first) patch.defaultView = first;
      }
      return patchJobConfig(draft, patch);
    }
    case "sandboxScreen":
      return patchJobConfig(draft, { sandboxScreens: { ...(config.sandboxScreens || {}), [spec.key]: !!value } });
    case "shiftColor": {
      const text = String(value ?? "");
      return patchJobConfig(draft, {
        shiftColors: text.trim() ? upsertShiftColorPreset(config, spec.color, text) : removeShiftColorPreset(config, spec.color),
      });
    }
    case "jobEdit":
      return jobs.some((j) => j.id === spec.id) ? { ...draft, editingJobId: spec.id } : draft;
    case "job":
      return setJobs(draft, jobs.map((j) => (j.id === spec.id ? { ...j, [spec.field]: value } : j)));
    case "jobPrimary":
      return value === false ? draft : setJobs(draft, jobs.map((j) => ({ ...j, isPrimary: j.id === spec.id })));
    case "jobAdd": {
      const editing = jobs.find((j) => j.id === draft.editingJobId) || jobs[0];
      // Start from the current job's settings, so only what differs needs
      // editing. The salary cycle is the new employer's own: it starts as the
      // calendar month instead of copying the other job's dates (e.g. 25–24).
      // eslint-disable-next-line no-unused-vars
      const { salaryCycleEndOfMonth, salaryStartDay, salaryEndDay, ...copied } = editing?.settings || {};
      const job = createJob({
        name: t("עבודה {0}", jobs.length + 1),
        settings: { ...copied, extraFunds: [], shiftTemplates: [] },
      });
      return setJobs(draft, [...jobs, job], job.id);
    }
    case "jobRemove": {
      // Asked first by the main app (the jobs' shifts go on save).
      const job = jobs.find((j) => j.id === spec.id);
      if (!job || jobs.length <= 1) return draft;
      const rest = jobs.filter((j) => j.id !== job.id);
      const next = job.isPrimary ? rest.map((j, i) => ({ ...j, isPrimary: i === 0 })) : rest;
      return setJobs(draft, next, draft.editingJobId === job.id ? next[0].id : draft.editingJobId);
    }
    default:
      return draft;
  }
}

// --- What the screen shows ----------------------------------------------

const str = (v) => (v === undefined || v === null ? "" : String(v));
const field = (key, label, config, errors, extra = {}) => ({
  type: "input",
  key,
  label,
  value: str(config[key]),
  error: errors[key] || null,
  op: { op: "field", key },
  ...extra,
});
const sw = (key, label, value, extra = {}) => ({ type: "switch", key, label, value: !!value, op: { op: "field", key }, ...extra });

const THRESHOLDS = [7, 8, 8.5, 9, 10, 12];
const LEADS = [
  { v: 0, label: "בדיוק בזמן" },
  { v: 10, label: "10 דק׳ לפני" },
  { v: 15, label: "15 דק׳ לפני" },
  { v: 30, label: "30 דק׳ לפני" },
];
const REPEATS = [
  { v: 0, label: "ללא" },
  { v: 10, label: "כל 10 דק׳" },
  { v: 15, label: "כל 15 דק׳" },
  { v: 30, label: "כל 30 דק׳" },
  { v: 60, label: "כל שעה" },
];
const COUNTS = [1, 2, 3, 5];
const MODULES = [
  { key: "calendar", label: "לוח שנה", icon: "calendar-outline" },
  { key: "list", label: "רשימת משמרות", icon: "list-outline" },
  { key: "stats", label: "סטטיסטיקות חודשיות", icon: "bar-chart-outline" },
  { key: "yearly", label: "סטטיסטיקות שנתיות", icon: "trophy-outline" },
];
const THEMES = [
  { key: "system", label: "לפי הטלפון", icon: "phone-portrait-outline" },
  { key: "light", label: "בהיר", icon: "sunny-outline" },
  { key: "dark", label: "כהה", icon: "moon-outline" },
];
const LANGS = [
  { key: "he", label: "עברית" },
  { key: "en", label: "English" },
];
const VIEWS = [
  { key: "calendar", label: "לוח שנה", icon: "calendar-outline" },
  { key: "list", label: "רשימה", icon: "list-outline" },
  { key: "stats", label: "חודשי", icon: "bar-chart-outline" },
  { key: "yearly", label: "שנתי", icon: "trophy-outline" },
];
const NOTIFY = {
  granted: { icon: "checkmark-circle", color: "green", text: "התראות מופעלות" },
  undetermined: { icon: "help-circle", color: "orange", text: "עוד לא אישרת התראות", button: "אפשר התראות" },
  denied: { icon: "close-circle", color: "red", text: "התראות חסומות. אפשר להפעיל אותן בהגדרות של האייפון.", button: "פתח הגדרות" },
  unavailable: { icon: "alert-circle", color: "textSecondary", text: "הגרסה המותקנת לא תומכת בהתראות. התקן גרסה חדשה של האפליקציה." },
};

function jobsSection(draft, jobErrors) {
  const jobs = getJobs(draft.full);
  const many = jobs.length > 1;
  const flatPct = Math.round(SECONDARY_JOB_TAX_RATE * 100);
  return {
    kind: "jobs",
    key: "jobs",
    title: t("העבודות שלי"),
    icon: "briefcase-outline",
    helper: t("לכל עבודה הגדרות שכר משלה. בחר עבודה כדי לערוך את ההגדרות שלה למטה."),
    addLabel: t("הוסף עבודה"),
    placeholder: t("שם העבודה"),
    jobs: jobs.map((job) => {
      const threshold = Number(job.coordinationThreshold) > 0;
      const coord = !job.isPrimary && many;
      const box = (field, label, suffix, placeholder) => ({ field, label, suffix, placeholder, value: str(job[field]) });
      return {
        id: job.id,
        name: t(str(job.name)),
        nameMissing: !str(job.name).trim(),
        editing: job.id === draft.editingJobId,
        error: jobErrors[job.id] || null,
        canDelete: many,
        primary: many ? { label: t("עבודה ראשית (נקודות זיכוי)"), value: !!job.isPrimary } : null,
        coordination: coord ? { label: t("יש תיאום מס"), value: !!job.taxCoordination } : null,
        boxes:
          coord && job.taxCoordination
            ? [
                box("coordinatedTaxRate", t("שיעור מס מהאישור"), "%", "10"),
                box("coordinationThreshold", t("עד ברוטו מצטבר (לא חובה)"), "₪", "24000"),
                ...(threshold
                  ? [
                      { ...box("coordinationStartMonth", t("חודש תחילת התיאום (1-12)"), "", "1"), value: str(job.coordinationStartMonth ?? "1") },
                      box("coordinationAboveRate", t("שיעור מס מעל הסכום"), "%", "31"),
                    ]
                  : []),
              ]
            : [],
        helper: !coord
          ? null
          : job.taxCoordination
            ? threshold && str(job.coordinationAboveRate).trim() !== ""
              ? t("מס {0}% עד שהברוטו מעבודה זו, מצטבר מחודש {1} ועד סוף השנה, מגיע ל-₪{2}. אחר כך {3}%.", job.coordinatedTaxRate || 0, job.coordinationStartMonth || 1, Math.round(Number(job.coordinationThreshold)).toLocaleString(), job.coordinationAboveRate)
              : t("אם באישור כתוב שיעור אחר מעל סכום מסוים, מלא את הסכום המלא בשקלים (למשל 24000) ואת השיעור שמעליו.")
            : t("עבודה נוספת בלי תיאום מס: ") + flatPct + t("% מס הכנסה, בלי נקודות זיכוי."),
      };
    }),
  };
}

function cycleSection(config, errors) {
  const month = isEndOfMonthCycle(config);
  const rows = [
    {
      type: "segment",
      key: "cycle",
      label: t("סוג מחזור"),
      options: [
        { key: "month", label: t("חודשי"), active: month, op: { op: "cycle", mode: "month" } },
        { key: "dates", label: t("תאריכים"), active: !month, op: { op: "cycle", mode: "dates" } },
      ],
    },
  ];
  if (month) {
    rows.push({ type: "note", key: "cycleNote", text: t("מה-1 ועד היום האחרון בחודש: 28 או 29 בפברואר, 30 או 31 בשאר החודשים"), plain: true });
  } else {
    rows.push({ type: "divider", key: "d1" });
    rows.push({ type: "day", key: "salaryStartDay", label: t("יום התחלה"), value: str(config.salaryStartDay), error: !!errors.salaryStartDay, op: { op: "cycleDay", key: "salaryStartDay" } });
    rows.push({ type: "day", key: "salaryEndDay", label: t("יום סיום"), value: str(config.salaryEndDay), error: !!errors.salaryEndDay, op: { op: "cycleDay", key: "salaryEndDay" } });
    if (errors.salaryStartDay || errors.salaryEndDay) rows.push({ type: "note", key: "cycleErr", text: t("טווח תקין: 1-31"), error: true, plain: true });
    rows.push({ type: "note", key: "cycleHelp", text: t("יום שאין בחודש (29–31) עובר ליום האחרון של אותו חודש"), plain: true });
  }
  return { kind: "card", key: "cycle", title: t("מחזור שכר"), icon: "calendar-outline", helper: describeSalaryCycle(config), rows };
}

function salarySection(config, errors) {
  const isGlobal = isGlobalWorker(config);
  const rows = [
    {
      type: "segment",
      key: "employmentType",
      label: t("סוג העסקה"),
      options: [
        { key: EMPLOYMENT_HOURLY, label: t("שעתי"), active: !isGlobal, op: { op: "field", key: "employmentType", value: EMPLOYMENT_HOURLY } },
        { key: EMPLOYMENT_GLOBAL, label: t("גלובלי"), active: isGlobal, op: { op: "field", key: "employmentType", value: EMPLOYMENT_GLOBAL } },
      ],
    },
  ];
  if (isGlobal) {
    const days = getWorkDays(config);
    rows.push(
      field("monthlySalary", t("שכר חודשי גלובלי"), config, errors, { suffix: "₪", helper: t("ברוטו חודשי קבוע") }),
      field("standardMonthlyHours", t("שעות תקן בחודש"), config, errors, {
        value: str(config.standardMonthlyHours ?? String(DEFAULT_STANDARD_MONTHLY_HOURS)),
        helper: t("לחישוב ערך שעה: ₪{0} לשעה", getHourlyRate(config).toFixed(2)),
      }),
      sw("globalOvertimeIncluded", t("שעות נוספות כלולות בשכר"), isGlobalOvertimeIncluded(config), { helper: t("כבוי = שעות נוספות משולמות בנוסף לפי מדרגות השעות הנוספות") }),
      sw("countNightHours", t("ספירת שעות לילה"), config.countNightHours !== false, { helper: t("מציג כמה שעות עבדת בין 22:00 ל־06:00. משמרת עם שעתיים לפחות בטווח הזה נחשבת משמרת לילה") }),
      field("minWeeklyHours", t("מינימום שעות שבועי"), config, errors, { helper: t("לפי החוזה. ריק = ללא מינימום") }),
      field("minMonthlyHours", t("מינימום שעות חודשי"), config, errors, { helper: t("לפי החוזה. ריק = ללא מינימום") }),
      {
        type: "days",
        key: "workDays",
        label: t("ימי עבודה בשבוע"),
        helper: t("לפי הימים האלה האפליקציה מחשבת כמה שעות צריך לעבוד כל יום כדי להגיע למינימום"),
        options: WEEKDAY_LABELS.map((label, day) => ({ key: String(day), label: t(label), active: days.includes(day), op: { op: "workDay", day } })),
      },
      sw("dailyTargetReminder", t("התראה כשמגיעים ליעד היומי"), isDailyTargetReminderOn(config), {
        helper: t("כשמתחילים משמרת בשעון, תגיע התראה בשעה שבה השלמת את השעות הנדרשות להיום"),
        askNotify: true,
      }),
    );
  } else {
    rows.push(field("hourlyRate", t("שכר שעתי"), config, errors, { suffix: "₪" }));
  }
  rows.push(
    field("travelDaily", t("נסיעות יומי"), config, errors, { suffix: "₪", helper: t("נוסף לכל יום עבודה") }),
    field("travelMonthlyFixed", t("נסיעות חודשי קבוע"), config, errors, { suffix: "₪", helper: t("למשל חופשי חודשי. אם מולא, מחליף את הנסיעות היומיות") }),
    field("monthlyGoal", t("יעד חודשי"), config, errors, { suffix: "₪" }),
  );
  return { kind: "card", key: "salary", title: t("שכר ועבודה"), icon: "cash-outline", helper: t("כל הערכים בשקלים (₪)"), rows: withDividers(rows) };
}

// A line between the rows of a card, like the old sheet.
function withDividers(rows) {
  const out = [];
  rows.forEach((r, i) => {
    if (i > 0) out.push({ type: "divider", key: `d_${r.key}` });
    out.push(r);
  });
  return out;
}

function overtimeSection(config, errors) {
  const tiers = Array.isArray(config.overtimeTiers) ? config.overtimeTiers : [];
  return {
    kind: "tiers",
    key: "overtime",
    title: t("שעות נוספות"),
    icon: "trending-up-outline",
    helper: t("הגדר לפי טווחי שעות"),
    labels: { from: t("מ-"), to: t("עד"), pct: "%" },
    example: t("לדוגמה: 0–8 = 100%, 8–10 = 125%, 10–12 = 140%"),
    addLabel: t("הוסף טווח"),
    canRemove: tiers.length > 1,
    tiers: tiers.map((tier, i) => ({
      key: String(i),
      from: str(tier.from),
      to: tier.to === null ? "" : str(tier.to),
      pct: String(Math.round((tier.multiplier || 1) * 100)),
      fromError: !!errors[`tier_from_${i}`],
      toError: !!errors[`tier_to_${i}`],
      pctError: !!errors[`tier_mult_${i}`],
    })),
  };
}

function bonusesSection(config, displayDate, error) {
  const all = Array.isArray(config.bonuses) ? config.bonuses : [];
  const monthKey = monthKeyOf(displayDate || new Date());
  const monthLabel = monthKeyLabel(monthKey);
  const shown = all.filter((b) => !b.month || b.month === monthKey);
  const others = all.length - shown.length;
  return {
    kind: "bonuses",
    key: "bonuses",
    title: t("בונוסים"),
    icon: "gift-outline",
    helper: t("אפשר להוסיף כמה בונוסים שרוצים, עם שם וסכום. בונוס הוא הכנסה חייבת במס."),
    error: error || null,
    empty: t("אין בונוסים ב") + monthLabel,
    placeholder: t("שם הבונוס (למשל מענק חג)"),
    addLabel: t("הוסף בונוס"),
    after: others > 0 ? t("עוד {0} בונוסים שמורים לחודשים אחרים. עבור לחודש שלהם כדי לערוך.", others) : null,
    bonuses: shown.map((b) => ({
      id: b.id,
      name: t(str(b.name)),
      amount: str(b.amount),
      options: [
        { key: "month", label: t("רק ב{0}", monthLabel), active: (b.month || null) === monthKey, op: { op: "bonus", id: b.id, field: "month", value: monthKey } },
        { key: "every", label: t("כל חודש"), active: !b.month, op: { op: "bonus", id: b.id, field: "month", value: null } },
      ],
    })),
  };
}

function fundsSection(config, error) {
  const funds = Array.isArray(config.extraFunds) ? config.extraFunds : [];
  return {
    kind: "funds",
    key: "funds",
    title: t("הפרשות נוספות"),
    icon: "wallet-outline",
    helper: t("קרן השתלמות, קופת גמל וכל הפרשה אחרת מהתלוש. חלק העובד יורד מהנטו."),
    error: error || null,
    empty: t("אין הפרשות נוספות"),
    placeholder: t("שם ההפרשה"),
    labels: { employee: t("עובד"), employer: t("מעסיק") },
    funds: funds.map((f) => ({ id: f.id, name: t(str(f.name)), employeePct: str(f.employeePct), employerPct: str(f.employerPct) })),
    add: [
      ...FUND_PRESETS.filter((p) => !funds.some((f) => f.name === p.name)).map((p) => ({ key: p.name, label: t(p.name), preset: p.name })),
      { key: "other", label: t("אחר"), preset: null },
    ],
  };
}

function preview(draft, checks, shiftsByJob, displayDate) {
  const { canSave, job, config } = checks;
  if (!canSave || !shiftsByJob || !displayDate || !job) return null;
  const shifts = shiftsByJob[job.id] || {};
  const date = new Date(displayDate);
  const monthly = getFilteredShiftsForMonth(shifts, config, date.getMonth(), date.getFullYear(), (d, s) =>
    calculateShiftEarned(d, s, config, shifts),
  );
  return calculateNetSalary(monthly, config, monthKeyOf(date));
}

/**
 * Everything the settings screen shows.
 *   draft:        newSettingsDraft(...) and its changes
 *   section:      a side menu shortcut ("profile", "salary", ...) or null
 *   notifyStatus: "granted" | "undetermined" | "denied" | "unavailable" | null
 *   lastBackupAt: ms or null
 */
export function settingsScreenData({
  visible,
  openKey = 0,
  draft,
  section = null,
  shiftsByJob,
  displayDate,
  notifyStatus = null,
  lastBackupAt = null,
  liveActivity = false,
  theme = T,
}) {
  const colors = screenColors(theme);
  colors.gradientAccent = (theme?.gradients?.accent || [colors.accent, colors.accentDark]).slice(0, 2);
  const checks = settingsChecks(draft);
  const { config, errors, jobErrors, job } = checks;
  const jobs = getJobs(draft.full);
  const show = (key) => !section || section === key;
  const parts = [];
  const group = (title) => parts.push({ kind: "group", key: `g_${title}`, title });

  if (show("profile")) {
    group(t("בסיסי"));
    parts.push({
      kind: "profile",
      key: "profile",
      displayName: config.userName ? config.userName : t("שם עובד"),
      sub: t("לחץ לשינוי הפרופיל"),
      label: t("שם מלא"),
      placeholder: t("הכנס שם..."),
      value: str(config.userName),
      error: errors.userName || null,
    });
    parts.push(jobsSection(draft, jobErrors));
    if (jobs.length > 1) parts.push({ kind: "banner", key: "banner", text: t("ההגדרות מכאן והלאה הן של: ") + str(job?.name) });
    parts.push(cycleSection(config, errors));
  }

  if (show("salary")) {
    if (section === "salary" && jobs.length > 1) parts.push({ kind: "banner", key: "banner2", text: t("ההגדרות כאן הן של: ") + str(job?.name) });
    group(t("שכר"));
    parts.push(salarySection(config, errors));
    parts.push(overtimeSection(config, errors));
    parts.push({
      kind: "card",
      key: "breaks",
      title: t("הפסקות"),
      icon: "pause-circle-outline",
      helper: t("קיזוז אוטומטי למשמרות ארוכות"),
      rows: withDividers([
        sw("isBreakDeducted", t("לקזז הפסקה אוטומטית?"), config.isBreakDeducted),
        ...(config.isBreakDeducted ? [field("breakDeduction", t("דקות לקיזוז"), config, errors, { suffix: t("דק׳") })] : []),
      ]),
    });
    group(t("מתקדם"));
    parts.push({
      kind: "card",
      key: "advanced",
      title: t("מתקדם"),
      icon: "options-outline",
      rows: withDividers([
        field("creditPoints", t("נקודות זיכוי"), config, errors, { helper: t("משותף לכל העבודות. נחשב רק בעבודה הראשית") }),
        field("pensionRate", t("אחוז פנסיה עובד"), config, errors, { value: String(Math.round((config.pensionRate || 0) * 100)), helper: t("לדוגמה: 6"), suffix: "%" }),
      ]),
    });
    parts.push(bonusesSection(config, displayDate, errors.bonuses));
    parts.push(fundsSection(config, errors.extraFunds));
    group(t("קיצורי דרך (Presets)"));
    parts.push({
      kind: "presets",
      key: "presets",
      title: t("זמני משמרות קבועים"),
      icon: "flash-outline",
      helper: t("הוסף או ערוך זמנים שמופיעים בהוספת משמרת"),
      placeholder: t("תווית"),
      addLabel: t("הוסף קיצור דרך"),
      presets: (config.presets || []).map((p, i) => ({ key: String(i), label: t(str(p.label)), start: str(p.start), end: str(p.end) })),
    });
    group(t("סיכום"));
    const stats = preview(draft, checks, shiftsByJob, displayDate);
    parts.push({
      kind: "preview",
      key: "preview",
      title: t("תצוגה מקדימה"),
      icon: "analytics-outline",
      helper: t("חישוב נטו חודשי לפי הנתונים"),
      net: stats ? `₪${stats.net.toLocaleString()}` : null,
      items: stats ? [t("ברוטו: ₪") + stats.gross, t("שעות: ") + stats.totalHours, t("משמרות: ") + stats.shiftCount] : [],
      hint: t("תקן ערכים כדי לראות חישוב"),
    });
  }

  if (show("notifications")) {
    group(t("התראות"));
    const st = notifyStatus && NOTIFY[notifyStatus];
    if (st) parts.push({ kind: "notify", key: "notify", icon: st.icon, color: colors[st.color], text: t(st.text), button: st.button ? t(st.button) : null });
    const s = getWorkAlertSettings(config);
    const rows = [sw("enabled", t("התראה כשמגיעים לשעות"), s.enabled, { op: { op: "workAlert", field: "enabled" }, askNotify: true, big: true })];
    if (s.enabled) {
      const chips = (key, label, options, value, f) => ({
        type: "chips",
        key,
        label,
        options: options.map((o) => ({ key: String(o.v), label: o.label, active: o.v === value, op: { op: "workAlert", field: f, value: o.v } })),
      });
      rows.push(chips("threshold", t("אחרי כמה שעות"), THRESHOLDS.map((h) => ({ v: h, label: t("{0} ש׳", h) })), s.thresholdHours, "thresholdHours"));
      rows.push(chips("lead", t("מתי להתריע"), LEADS.map((o) => ({ ...o, label: t(o.label) })), s.leadMinutes, "leadMinutes"));
      const repeat = chips("repeat", t("תזכורות אחרי שעברת"), REPEATS.map((o) => ({ ...o, label: t(o.label) })), s.repeatMinutes, "repeatMinutes");
      if (s.repeatMinutes > 0) repeat.more = chips("count", t("כמה תזכורות"), COUNTS.map((c) => ({ v: c, label: String(c) })), s.repeatCount, "repeatCount");
      rows.push(repeat);
    }
    parts.push({
      kind: "card",
      key: "workAlert",
      title: t("התראת שעות עבודה"),
      icon: "notifications-outline",
      helper: t("כשמשמרת פועלת בשעון, תקבל התראה כשתגיע למספר השעות. בימים שהבוס אישר שעות נוספות, סמן זאת בשעון המשמרת ולא תקבל תזכורות לסיים."),
      rows: withDividers(rows),
    });
    // iPhone only: the running shift's timer on the lock screen and in the
    // Dynamic Island (one switch, iOS shows both or neither).
    if (liveActivity) {
      parts.push({
        kind: "card",
        key: "liveActivity",
        title: t("טיימר במסך הנעילה"),
        icon: "phone-portrait-outline",
        helper: t("כשמשמרת פועלת, הטיימר מופיע במסך הנעילה וב-Dynamic Island, עם כפתור לסיום המשמרת."),
        rows: [sw("liveActivity", t("הצג במסך הנעילה וב-Dynamic Island"), config.liveActivity !== false, { big: true })],
      });
    }
  }

  if (show("display")) {
    group(t("תצוגה"));
    const themeMode = config.themeMode || "system";
    parts.push({
      kind: "choices",
      key: "theme",
      title: t("ערכת צבעים"),
      hint: t("\"לפי הטלפון\" עובר לכהה כשהטלפון במצב כהה."),
      options: THEMES.map((o) => ({ key: o.key, label: t(o.label), icon: o.icon, active: themeMode === o.key, op: { op: "field", key: "themeMode", value: o.key } })),
    });
    const lang = config.language === "en" ? "en" : "he";
    parts.push({
      kind: "choices",
      key: "language",
      title: isRTL() ? "שפה · Language" : "Language · שפה",
      options: LANGS.map((o) => ({ key: o.key, label: o.label, icon: "language-outline", active: lang === o.key, op: { op: "field", key: "language", value: o.key } })),
    });
    const enabledModules = config.enabledModules || {};
    const defaultView = config.defaultView || "calendar";
    parts.push({
      kind: "radios",
      key: "defaultView",
      title: t("מסך פתיחה"),
      options: VIEWS.filter((v) => enabledModules[v.key] !== false).map((v) => ({
        key: v.key,
        label: t(v.label),
        icon: v.icon,
        active: defaultView === v.key,
        op: { op: "field", key: "defaultView", value: v.key },
      })),
    });
    const enabledCount = Object.values(enabledModules).filter(Boolean).length;
    parts.push({
      kind: "toggles",
      key: "modules",
      title: t("מודולים פעילים"),
      hint: t("לפחות מודול אחד חייב להישאר פעיל"),
      options: MODULES.map((m) => {
        const on = enabledModules[m.key] !== false;
        return { key: m.key, label: t(m.label), icon: m.icon, value: on, disabled: on && enabledCount <= 1, op: { op: "module", key: m.key } };
      }),
    });
    parts.push({
      kind: "toggles",
      key: "sandboxScreens",
      title: t("מסכים חדשים (ניסיון)"),
      hint: t("הגרסה החדשה של המסך רצה כמו האפליקציות שבונים בבית. כיבוי מחזיר את המסך הקודם."),
      // The first launch runs once, so its new version can be looked at here.
      button: { label: t("הצגת ההפעלה הראשונה"), icon: "eye-outline", what: "previewOnboarding" },
      options: SANDBOX_SCREENS.map((m) => ({
        key: m.key,
        label: t(m.label),
        icon: "flask-outline",
        value: sandboxScreenOn(config, m.key),
        op: { op: "sandboxScreen", key: m.key },
      })),
    });
    parts.push({
      kind: "colors",
      key: "shiftColors",
      title: t("צבעי משמרות"),
      placeholder: t("מה הצבע הזה אומר?"),
      hint: t("בוחרים צבע למשמרת בעריכת המשמרת. צבע עם משמעות מופיע במקרא של לוח השנה."),
      colors: SHIFT_COLOR_PALETTE.map((c) => ({ key: c, color: c, label: getShiftColorLabel(config, c) || "" })),
    });
    group(t("נתונים"));
    parts.push({
      kind: "card",
      key: "appLock",
      title: t("נעילה"),
      icon: "lock-closed-outline",
      helper: t("האפליקציה תבקש Face ID (או את קוד הטלפון) כשנפתחת, ואחרי דקה ברקע."),
      rows: [{ type: "switch", key: "appLock", label: t("נעילה עם Face ID"), value: !!config.appLock, big: true, native: "appLock" }],
    });
    parts.push({
      kind: "data",
      key: "data",
      title: t("ניהול נתונים"),
      backup: t("גיבוי נתונים"),
      restore: t("שחזור נתונים"),
      last: describeLastBackup(lastBackupAt),
      info: t("המשמרות שמורות רק בטלפון. גיבוי יוצר קובץ עם כל העבודות והמשמרות: בחר \"שמור בקבצים\" כדי לשמור אותו ב-iCloud Drive. שחזור מחליף את כל הנתונים באפליקציה בנתוני הקובץ."),
    });
  }

  return {
    visible: !!visible,
    openKey,
    colors,
    canSave: checks.canSave,
    words: { cancel: t("ביטול"), save: t("שמור"), title: SECTION_TITLES[section] ? t(SECTION_TITLES[section]) : t("הגדרות") },
    parts,
  };
}
