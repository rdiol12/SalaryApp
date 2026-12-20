import { t } from "../../shared/i18n";
/**
 * What the block settings can offer: the live values a block can show,
 * how to format them, colors and icons. Labels are what users see.
 */

/** Values from the data context, by path (see dataContext.js). */
export const DATA_FIELDS = [
  { path: "month.net", label: "נטו החודש", format: "currency" },
  { path: "month.gross", label: "ברוטו החודש", format: "currency" },
  { path: "month.hours", label: "שעות החודש", format: "hours" },
  { path: "month.shiftCount", label: "משמרות החודש", format: "number" },
  { path: "month.label", label: "שם החודש", format: "text" },
  { path: "today.hours", label: "שעות היום", format: "hours" },
  { path: "goal.target", label: "יעד חודשי", format: "currency" },
  { path: "goal.remaining", label: "נותר ליעד", format: "currency" },
  { path: "goal.progress", label: "התקדמות ליעד (%)", format: "percent" },
  { path: "job.name", label: "שם העבודה", format: "text" },
  { path: "user.name", label: "השם שלי", format: "text" },
  { path: "year.net", label: "נטו ב-12 החודשים האחרונים", format: "currency" },
];

/**
 * DATA_FIELDS plus the user's custom shift fields (tips, km…), read from
 * the data context. Labels of custom fields are the user's own text.
 */
export function dataFieldsFor(data) {
  const custom = Array.isArray(data?.customFields) ? data.customFields : [];
  if (!custom.length) return DATA_FIELDS;
  return [
    ...DATA_FIELDS,
    ...custom.flatMap((f) => [
      { path: `month.custom.${f.key}`, label: t("{0} החודש", f.label), format: f.kind === "currency" ? "currency" : "number", raw: true },
      { path: `today.custom.${f.key}`, label: t("{0} היום", f.label), format: f.kind === "currency" ? "currency" : "number", raw: true },
    ]),
  ];
}

/** Lists a chart can draw ([{ label, value }]). */
export const CHART_SERIES = [
  { path: "month.byWeek", label: "נטו לפי שבוע", format: "currency" },
  { path: "month.byDay", label: "שעות לפי יום", format: "hours" },
  { path: "year.byMonth", label: "נטו לפי חודש (שנה)", format: "currency" },
];

export const FORMATS = [
  { value: "currency", label: "₪ סכום" },
  { value: "hours", label: "שעות" },
  { value: "number", label: "מספר" },
  { value: "percent", label: "אחוזים" },
  { value: "text", label: "טקסט" },
];

/** Theme color names a block may use (resolved against T when drawn). */
export const COLORS = [
  { value: "accent", label: "כחול" },
  { value: "green", label: "ירוק" },
  { value: "orange", label: "כתום" },
  { value: "purple", label: "סגול" },
  { value: "red", label: "אדום" },
  { value: "text", label: "רגיל" },
];

export const ICONS = [
  "apps-outline", "home-outline", "cash-outline", "wallet-outline", "time-outline",
  "calendar-outline", "stats-chart-outline", "trophy-outline", "flag-outline",
  "star-outline", "briefcase-outline", "heart-outline", "rocket-outline",
  "add-circle-outline", "play-circle-outline", "stop-circle-outline",
];

export const dataFieldLabel = (path) =>
  DATA_FIELDS.find((f) => f.path === path)?.label || path;

const round2 = (n) => Math.round(n * 100) / 100;

export function formatValue(value, format = "number") {
  if (value === undefined || value === null || value === "") return "—";
  if (format === "text") return String(value);
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value);
  switch (format) {
    case "currency":
      return `₪${Math.round(n).toLocaleString()}`;
    case "hours":
      return t("{0} שע׳", round2(n));
    case "percent":
      return `${Math.round(n)}%`;
    default:
      return String(round2(n));
  }
}
