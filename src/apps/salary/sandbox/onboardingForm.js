/**
 * The first-launch welcome (onboarding) in the sandbox (plan phase 4). The
 * main app keeps the answers and turns them into the first config with the
 * same rules as the old screen (screens/OnboardingScreen.js, which uses
 * onboardingConfig too); screens/Onboarding.jsx is the layout.
 *
 *   draft = { step, userName, employmentType, hourlyRate, monthlySalary,
 *             travelDaily, salaryStartDay, cycleEndOfMonth, restored }
 *   step: 0 welcome, 1 profile, 2 salary cycle, 3 restore, 4 done
 */
import { t } from "../../../shared/i18n";
import { darkTheme as T } from "../../../shared/theme.js";
import { screenColors } from "./screenData.js";

export const LAST_STEP = 4;

export const newOnboardingDraft = () => ({
  step: 0,
  dir: 1,
  userName: "",
  employmentType: "hourly",
  hourlyRate: "",
  monthlySalary: "",
  travelDaily: "0",
  salaryStartDay: "25",
  cycleEndOfMonth: false,
  restored: false,
});

const FIELDS = ["userName", "hourlyRate", "monthlySalary", "travelDaily", "salaryStartDay"];

/** One change from the screen; the same draft when nothing changes. */
export function applyOnboardingOp(draft, spec = {}) {
  switch (spec.op) {
    case "next":
      return draft.step < LAST_STEP ? { ...draft, step: draft.step + 1, dir: 1 } : draft;
    case "back":
      return draft.step > 1 ? { ...draft, step: draft.step - 1, dir: -1 } : draft;
    case "field":
      return FIELDS.includes(spec.key) ? { ...draft, [spec.key]: String(spec.value ?? "") } : draft;
    case "employment":
      return spec.value === "global" || spec.value === "hourly" ? { ...draft, employmentType: spec.value } : draft;
    case "cycle":
      return { ...draft, cycleEndOfMonth: !!spec.value };
    case "restored":
      // A backup was read: go on to "done".
      return { ...draft, restored: true, step: LAST_STEP, dir: 1 };
    default:
      return draft;
  }
}

/**
 * The salary cycle chosen. End of month: the 1st to the month's last day.
 * Otherwise the cycle ends the day before the start day.
 */
export function onboardingCycleConfig(salaryStartDay, cycleEndOfMonth) {
  const start = parseInt(salaryStartDay, 10);
  if (cycleEndOfMonth || start === 1) return { salaryCycleEndOfMonth: true, salaryStartDay: "1", salaryEndDay: "31" };
  const day = Number.isInteger(start) && start > 1 && start <= 31 ? start : 25;
  return { salaryCycleEndOfMonth: false, salaryStartDay: String(day), salaryEndDay: String(day - 1) };
}

/** The first config, from the answers. Shared with the old screen. */
export function onboardingConfig(answers, language) {
  return {
    userName: String(answers.userName || "").trim() || t("משתמש"),
    employmentType: answers.employmentType,
    hourlyRate: answers.hourlyRate || "40",
    ...(answers.employmentType === "global" ? { monthlySalary: answers.monthlySalary || "0" } : {}),
    travelDaily: answers.travelDaily || "0",
    ...onboardingCycleConfig(answers.salaryStartDay, answers.cycleEndOfMonth),
    language,
  };
}

/** The end day shown next to the start day. */
const endDayLabel = (salaryStartDay) => {
  const n = parseInt(salaryStartDay, 10);
  return Number.isInteger(n) && n > 1 && n <= 31 ? String(n - 1) : t("סוף החודש");
};

/**
 * What the screen shows.
 *   restoring: a backup file is being read
 *   preview:   opened from Settings to look at; nothing is saved
 */
export function onboardingScreenData({ draft, language = "he", restoring = false, preview = false, theme = T, visible = true }) {
  const colors = screenColors(theme);
  const d = draft;
  return {
    visible: !!visible,
    preview: !!preview,
    colors,
    step: d.step,
    dir: d.dir,
    restoring: !!restoring,
    language,
    // Typed text lines up like the old screen: to the right in Hebrew.
    rtl: language !== "en",
    languages: [
      { key: "he", label: "עברית", active: language === "he" },
      { key: "en", label: "English", active: language === "en" },
    ],
    values: {
      userName: d.userName,
      hourlyRate: d.hourlyRate,
      monthlySalary: d.monthlySalary,
      travelDaily: d.travelDaily,
      salaryStartDay: d.salaryStartDay,
      endDay: endDayLabel(d.salaryStartDay),
    },
    employment: [
      { key: "hourly", label: t("שעתי"), active: d.employmentType === "hourly" },
      { key: "global", label: t("גלובלי (חודשי)"), active: d.employmentType === "global" },
    ],
    global: d.employmentType === "global",
    cycle: [
      { key: "end", value: true, label: t("סוף החודש"), active: d.cycleEndOfMonth === true },
      { key: "start", value: false, label: t("יום התחלה אחר"), active: d.cycleEndOfMonth === false },
    ],
    endOfMonth: d.cycleEndOfMonth,
    restored: d.restored,
    words: {
      welcome: t("ברוכים הבאים לבית"),
      welcomeSub: t("נגדיר כמה פרטים לפני שנתחיל"),
      start: t("בואו נתחיל"),
      profileTitle: t("הגדרת פרופיל"),
      profileSub: t("כמה פרטים על העסקה שלך"),
      name: t("מה שמך?"),
      namePlaceholder: t("שם מלא"),
      employment: t("סוג העסקה"),
      monthly: t("שכר חודשי ברוטו (₪)"),
      monthlyPlaceholder: t("לדוגמה: 12000"),
      hourly: t("שכר שעתי (₪)"),
      hourlyPlaceholder: t("לדוגמה: 40"),
      travel: t("נסיעות יומי (₪) — אופציונלי"),
      cycleTitle: t("מחזור שכר"),
      cycleSub: t("מתי מסתיים מחזור השכר שלך?"),
      startDay: t("יום התחלה"),
      endDay: t("יום סיום"),
      cycleHelp: d.cycleEndOfMonth ? t("מה-1 ועד היום האחרון בחודש (28–31 ימים, לפי החודש)") : t("לרוב בין ה-25 לחודש הקודם לה-24 בחודש הנוכחי"),
      restoreTitle: t("שחזור מגיבוי"),
      restoreSub: t("האם יש לך קובץ גיבוי מהאפליקציה?"),
      restoreYes: t("כן, שחזר"),
      restoreNo: t("לא, התחל מחדש"),
      done: t("הכל מוכן! בואו נתחיל"),
      restoredNote: t("✓ הנתונים שוחזרו בהצלחה"),
      enter: t("כניסה לאפליקציה"),
      back: t("חזור"),
      next: t("הבא"),
    },
  };
}
