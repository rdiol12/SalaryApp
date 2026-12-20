/**
 * What the salary screens that run in the sandbox draw from. The pay math
 * stays here in the main app (it also fills the widget); the sandbox screen
 * gets ready rows, words in the user's language and the theme's colors,
 * so its code is only layout. Pure, so it is tested without a phone.
 */
import { darkTheme as T } from "../../../shared/theme.js";
import { t } from "../../../shared/i18n";
import { getShiftCustomColor } from "../utils/shiftColors.js";
import { parseDateLocal } from "../utils/shiftFilters.js";
import { sumContractHours } from "../utils/workHours.js";

/** The colors a sandbox screen uses: the current light or dark palette. */
export function screenColors(theme = T) {
  const pick = [
    "bg", "cardBg", "border", "text", "textSecondary", "textMuted", "textPlaceholder",
    "accent", "accentLight", "accentDark", "red", "green", "orange",
  ];
  const out = {};
  for (const k of pick) out[k] = theme[k];
  out.radiusMd = theme.radiusMd;
  out.shadowSm = theme.shadows?.sm || null;
  return out;
}

const TYPE_STRIP = { עבודה: "accent", שבת: "orange", מחלה: "red", חופש: "green" };

const dayNames = () => [t("ראשון"), t("שני"), t("שלישי"), t("רביעי"), t("חמישי"), t("שישי"), t("שבת")];

const shortDate = (dateStr) => {
  const parts = String(dateStr || "").split("-");
  return parts.length < 3 ? "--" : `${parts[2]}.${parts[1]}`;
};

/**
 * The shift list ("רשימה"): the same rows and totals ListView shows.
 *   shifts:        the month's shifts (engine.data.month.shifts)
 *   hoursOnly:     a global (monthly salary) job, so pay per row is hidden
 *   standardHours: the job's standard hours, shown against the month total
 *   jobName:       shown above the list when there are several jobs
 */
export function listScreenData({ shifts = [], hoursOnly = false, standardHours = null, jobName = null, bottomPad = 88, theme = T } = {}) {
  const colors = screenColors(theme);
  const days = dayNames();
  const rows = shifts.map((s) => ({
    date: s.date,
    dateText: shortDate(s.date),
    dayName: days[parseDateLocal(s.date).getDay()],
    start: s.startTime || "--:--",
    end: s.endTime || "--:--",
    hours: s.totalHours || "0.00",
    earned: s.earned ? `₪${Math.round(Number(s.earned)).toLocaleString()}` : "-",
    strip: getShiftCustomColor(s) || colors[TYPE_STRIP[s.type] || "accent"],
  }));
  const monthHours = sumContractHours(shifts);
  return {
    screen: "list",
    rows,
    hoursOnly: !!hoursOnly,
    jobTitle: jobName ? `${t("משמרות ב")}${jobName}` : null,
    hoursSummary: hoursOnly
      ? {
          value: `${monthHours.toFixed(1)}${standardHours ? ` / ${standardHours}` : ""}`,
          label: `${t("שעות החודש")}${standardHours ? t(" (מתוך שעות תקן)") : ""}`,
        }
      : null,
    bottomPad,
    colors,
    words: {
      day: t("יום"),
      start: t("התחלה"),
      end: t("סיום"),
      hours: t("שעות"),
      pay: t("שכר"),
      delete: t("מחיקה"),
      emptyTitle: t("אין משמרות להצגה"),
      emptySub: t("הוסף משמרת מלוח השנה או מכפתור הפלוס"),
    },
  };
}
