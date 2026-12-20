/**
 * The templates gallery: ready pages and blocks users add with one tap,
 * then change as they like. Everything is built here, offline.
 *
 * A template is { id, kind: "page" | "block", title, description, icon, build() }.
 * build() returns a page ({ title, tabLabel, icon, root }) or a block; ids
 * are given when it is added (addImportedPages renumbers pages, blocks get
 * newBlockId).
 */
import { t } from "../../shared/i18n";

const PER_HOUR = () => `// ${t("נטו לכל שעת עבודה החודש")}
const h = api.data.month.hours;
return api.block("statCard", {
  label: ${JSON.stringify(t("נטו לשעה"))},
  value: h ? Math.round(api.data.month.net / h) : 0,
  format: "currency",
  icon: "time-outline",
  color: "purple",
});`;

const WEEKLY_GOAL = () => `// ${t("כמה שעות עבדת השבוע (ראשון עד שבת) מול יעד שבועי")}
const GOAL = 40; // ${t("אפשר לשנות")}
const today = new Date(api.data.today.date + "T00:00");
const start = new Date(today);
start.setDate(today.getDate() - today.getDay());
let hours = 0;
for (const [date, s] of Object.entries(api.shifts)) {
  const d = new Date(date + "T00:00");
  if (d >= start && d <= today) hours += Number(s.totalHours) || 0;
}
return [
  api.block("progress", { label: ${JSON.stringify(t("יעד שבועי: {0} שעות", "@@"))}.replace("@@", GOAL), value: hours, max: GOAL, color: "orange" }),
  api.block("text", { text: hours >= GOAL ? ${JSON.stringify(t("הגעת ליעד השבועי"))} : ${JSON.stringify(t("נשארו {0} שעות", "@@"))}.replace("@@", Math.round((GOAL - hours) * 10) / 10), secondary: true }),
];`;

const COPY_YESTERDAY = () => `// ${t("מעתיק את המשמרת של אתמול להיום")}
const d = new Date(api.data.today.date + "T00:00");
d.setDate(d.getDate() - 1);
const pad = (n) => String(n).padStart(2, "0");
const yesterday = d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const shift = api.shifts[yesterday];
if (!shift) return ${JSON.stringify(t("אין משמרת אתמול"))};
api.saveShift(api.data.today.date, { ...shift, notes: ${JSON.stringify(t("הועתק מאתמול"))} });
return ${JSON.stringify(t("המשמרת של אתמול הועתקה להיום"))};`;

const BEST_DAY = () => `// ${t("היום שבו הרווחת הכי הרבה החודש")}
const best = api.data.month.shifts.reduce((a, s) => (!a || (s.earned || 0) > (a.earned || 0) ? s : a), null);
if (!best) return ${JSON.stringify(t("אין עדיין משמרות החודש"))};
return api.block("statCard", {
  label: ${JSON.stringify(t("היום הכי רווחי: {0}", "@@"))}.replace("@@", best.date.split("-").reverse().join(".")),
  value: Math.round(best.earned || 0),
  format: "currency",
  icon: "trophy-outline",
  color: "green",
});`;

const scroll = (children) => ({ id: "root", type: "scroll", children });

export const TEMPLATES = [
  {
    id: "overview",
    kind: "page",
    icon: "speedometer-outline",
    title: "סיכום החודש",
    description: "נטו, יעד, גרף לפי שבוע וגרף שנתי, עם כרטיס שמשנה צבע לפי היעד.",
    build: () => ({
      title: t("סיכום החודש"),
      tabLabel: t("סיכום"),
      icon: "speedometer-outline",
      activeIcon: "speedometer",
      root: scroll([
        { id: "a", type: "statCard", props: { label: t("נטו החודש"), value: "=month.net", format: "currency", icon: "cash-outline", color: "accent", bg: '=if(goal.target > 0 && goal.remaining == 0, "green", "accent")' } },
        { id: "b", type: "progress", props: { label: t("התקדמות ליעד"), value: "=month.net", max: "=goal.target", color: "accent" } },
        { id: "c", type: "chart", props: { title: "", series: "month.byWeek", kind: "bar", color: "accent" } },
        { id: "d", type: "chart", props: { title: "", series: "year.byMonth", kind: "line", color: "purple" } },
      ]),
    }),
  },
  {
    id: "rent",
    kind: "page",
    icon: "home-outline",
    title: "מעקב שכר דירה",
    description: "כמה נשאר אחרי שכר הדירה. הכרטיס אדום כל עוד הנטו לא מכסה אותו. משנים את הסכום (3,500) בנוסחאות.",
    build: () => ({
      title: t("מעקב שכר דירה"),
      tabLabel: t("דירה"),
      icon: "home-outline",
      activeIcon: "home",
      root: scroll([
        { id: "a", type: "statCard", props: { label: t("נשאר אחרי שכר דירה"), value: "=month.net - 3500", format: "currency", icon: "wallet-outline", color: '=if(month.net >= 3500, "green", "red")', bg: '=if(month.net >= 3500, "green", "red")' } },
        { id: "b", type: "progress", props: { label: t("כיסוי שכר הדירה"), value: "=month.net", max: 3500, color: "orange" } },
        { id: "c", type: "statCard", props: { label: t("שעות החודש"), value: "=month.hours", format: "hours", icon: "time-outline", color: "text" } },
      ]),
    }),
  },
  {
    id: "weeklyGoal",
    kind: "block",
    icon: "flag-outline",
    title: "יעד שעות שבועי",
    description: "סקריפט שסופר את שעות השבוע מול יעד (40 שעות, אפשר לשנות בקוד).",
    build: () => ({ type: "script", props: { mode: "show", code: WEEKLY_GOAL() } }),
  },
  {
    id: "perHour",
    kind: "block",
    icon: "time-outline",
    title: "נטו לשעה",
    description: "סקריפט שמחשב כמה נטו יצא לכל שעת עבודה החודש.",
    build: () => ({ type: "script", props: { mode: "show", code: PER_HOUR() } }),
  },
  {
    id: "bestDay",
    kind: "block",
    icon: "trophy-outline",
    title: "היום הכי רווחי",
    description: "סקריפט שמוצא את המשמרת עם הכי הרבה כסף החודש.",
    build: () => ({ type: "script", props: { mode: "show", code: BEST_DAY() } }),
  },
  {
    id: "copyYesterday",
    kind: "block",
    icon: "copy-outline",
    title: "העתקת המשמרת של אתמול",
    description: "כפתור שמעתיק את המשמרת של אתמול להיום. אם כבר יש משמרת היום, הוא שואל קודם.",
    build: () => ({ type: "script", props: { mode: "button", buttonLabel: t("העתקת אתמול להיום"), code: COPY_YESTERDAY() } }),
  },
  {
    id: "hoursChart",
    kind: "block",
    icon: "bar-chart-outline",
    title: "גרף שעות לפי יום",
    description: "עמודות של שעות העבודה בכל יום החודש.",
    build: () => ({ type: "chart", props: { title: "", series: "month.byDay", kind: "bar", color: "orange" } }),
  },
  {
    id: "goalCard",
    kind: "block",
    icon: "color-palette-outline",
    title: "כרטיס שמשנה צבע",
    description: "נותר ליעד: אדום כשעוד רחוק, כתום כשקרוב, ירוק כשהגעת.",
    build: () => ({
      type: "statCard",
      props: {
        label: t("נותר ליעד"),
        value: "=goal.remaining",
        format: "currency",
        icon: "flag-outline",
        color: '=if(goal.remaining == 0, "green", if(goal.progress >= 75, "orange", "red"))',
        bg: '=if(goal.remaining == 0, "green", if(goal.progress >= 75, "orange", "red"))',
      },
    }),
  },
];
