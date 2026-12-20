/**
 * What the salary screens that run in the sandbox draw from. The pay math
 * stays here in the main app (it also fills the widget); the sandbox screen
 * gets ready rows, words in the user's language and the theme's colors,
 * so its code is only layout. Pure, so it is tested without a phone.
 */
import { darkTheme as T } from "../../../shared/theme.js";
import { t, isRTL } from "../../../shared/i18n";
import { getShiftCustomColor } from "../utils/shiftColors.js";
import { parseDateLocal } from "../utils/shiftFilters.js";
import {
  sumContractHours,
  isNightHoursCounted,
  getContractMinimums,
  compareToMinimum,
  formatHours,
} from "../utils/workHours.js";
import { formatDateLocal } from "../utils/shiftFilters.js";
import { isDateInSalaryMonth } from "../utils/salaryCycle.js";
import { getOvertimeTiers, getTypeColor, computeTieredBreakdown } from "../utils/overtimeUtils.js";
import { getShiftColorPresets, getShiftColorLabel } from "../utils/shiftColors.js";
import { getHourlyRate, isGlobalWorker } from "../utils/employment.js";
import { shiftPayPercent } from "../utils/shiftUtils.js";
import { getWeekSummary } from "../utils/weekSummary.js";
import { orderSections } from "../../../bayit/engine/sections.js";

/** The colors a sandbox screen uses: the current light or dark palette. */
export function screenColors(theme = T) {
  const pick = [
    "bg", "cardBg", "border", "text", "textSecondary", "textMuted", "textPlaceholder",
    "accent", "accentLight", "accentDark", "red", "green", "orange", "purple",
    "cardBgElevated", "tint", "tintStrong", "glassBg", "glassBorder", "inputBg", "redLight", "divider",
    "greenLight", "yellow",
  ];
  const out = {};
  for (const k of pick) out[k] = theme[k];
  out.radiusSm = theme.radiusSm;
  out.radiusMd = theme.radiusMd;
  out.radiusLg = theme.radiusLg;
  out.shadowSm = theme.shadows?.sm || null;
  out.shadowMd = theme.shadows?.md || null;
  out.shadowLg = theme.shadows?.lg || null;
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

const MONTHS_HEB = ["ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"];
const pad2 = (n) => String(n).padStart(2, "0");

/** The weeks shown for a month: Sunday first, days of the months around it included. */
export function monthGrid(year, month) {
  const first = new Date(year, month, 1);
  const last = new Date(year, month + 1, 0);
  const start = new Date(year, month, 1 - first.getDay());
  const weeks = [];
  for (let d = new Date(start); d <= last || weeks.length === 0 || weeks[weeks.length - 1].length < 7; ) {
    if (!weeks.length || weeks[weeks.length - 1].length === 7) {
      if (d > last) break;
      weeks.push([]);
    }
    weeks[weeks.length - 1].push({ date: formatDateLocal(d), day: d.getDate(), outside: d.getMonth() !== month });
    d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
  }
  return weeks;
}

/**
 * The calendar ("לוח"): the month grid, the color legend, the chosen
 * day's shift and its week, as CalendarView draws them.
 */
export function calendarScreenData({
  shifts = {},
  config = {},
  selectedDate = null,
  displayDate = new Date(),
  calculateEarned = () => 0,
  sections,
  sectionIds = ["calendar", "legend", "shiftDetail", "week"],
  bottomPad = 88,
  today = new Date(),
  theme = T,
} = {}) {
  const colors = screenColors(theme);
  const viewed = new Date(displayDate);
  const year = viewed.getFullYear();
  const month = viewed.getMonth();
  const todayKey = formatDateLocal(today);
  const tiers = getOvertimeTiers(config);

  const weeks = monthGrid(year, month).map((week) =>
    week.map((cell) => {
      const shift = shifts[cell.date];
      const custom = shift ? getShiftCustomColor(shift) : null;
      const overtime =
        shift && shift.type === "עבודה"
          ? tiers.some((x) => Number(x.multiplier || 1) > 1 && Number(shift.totalHours || 0) > Number(x.from || 0))
          : false;
      return {
        ...cell,
        inCycle: isDateInSalaryMonth(config, cell.date, month, year),
        today: cell.date === todayKey,
        selected: cell.date === selectedDate,
        custom,
        dot: shift && !custom ? (overtime ? colors.orange : getTypeColor(shift.type, colors)) : null,
        hours: shift ? Number(shift.totalHours || 0).toFixed(1) : null,
      };
    }),
  );

  // The chosen day's shift.
  const shift = selectedDate ? shifts[selectedDate] : null;
  const hoursOnly = isGlobalWorker(config);
  let detail = null;
  if (shift) {
    const rate = getHourlyRate(config);
    const percent = shiftPayPercent(shift, selectedDate);
    const hours = Number(shift.totalHours || 0);
    const custom = getShiftCustomColor(shift);
    const breakdown = shift.type === "עבודה" ? computeTieredBreakdown(hours, rate, percent, config) : [];
    detail = {
      date: selectedDate,
      subtitle: config.hasMultipleJobs ? `${config.jobName} · ${selectedDate}` : selectedDate,
      totalHours: shift.totalHours || "0.00",
      start: shift.startTime || "--:--",
      end: shift.endTime || "--:--",
      type: shift.type ? t(shift.type) : t("עבודה"),
      rate: `${Math.round(percent * 100)}%`,
      third: hoursOnly
        ? { label: t("שעות"), value: hours.toFixed(2), icon: "time-outline" }
        : { label: t("שכר"), value: `₪${Math.round(calculateEarned(selectedDate, shift))}`, icon: "cash-outline" },
      colorTag: custom ? { color: custom, label: getShiftColorLabel(config, custom) || t("צבע מותאם") } : null,
      overtime: breakdown.map((b) => ({
        hours: `${b.hours.toFixed(2)}${t(" שעות")}`,
        label: `${b.multiplier * 100}% (${b.from}-${b.to || "∞"})`,
        value: hoursOnly ? null : `₪${Math.round(b.amount)}`,
      })),
      notes: shift.notes || null,
    };
  }

  // The chosen day's week.
  const w = getWeekSummary(selectedDate, shifts, config, calculateEarned, colors);
  const jobLabel = config.hasMultipleJobs ? ` · ${config.jobName}` : "";
  const min = hoursOnly ? compareToMinimum(w.workHours, getContractMinimums(config).weekly) : null;
  const week = {
    title: `${t("סיכום שבועי")}${jobLabel}`,
    range: w.range,
    main: [
      ...(hoursOnly ? [] : [{ label: t("שכר"), value: `₪${w.totalEarned}` }]),
      { label: t("משמרות"), value: String(w.shiftCount) },
      { label: t("שעות"), value: w.totalHours },
    ],
    secondary: [
      { label: t("שעות נוספות"), value: w.overtimeHours },
      ...(hoursOnly ? [] : [{ label: t("תוספת"), value: `₪${w.overtimeExtra}` }]),
      ...(hoursOnly && isNightHoursCounted(config) ? [{ label: t("שעות לילה"), value: formatHours(w.nightHours) }] : []),
      hoursOnly ? { label: t("ממוצע שעות ליום"), value: w.dailyAvgHours } : { label: t("ממוצע יומי"), value: w.dailyAvg },
    ],
    minimum: min
      ? {
          met: !!min.met,
          text: min.met
            ? t("עמדת במינימום השבועי: {0} מתוך {1} שעות", formatHours(min.hours), formatHours(min.minimum))
            : t("חסרות {0} שעות למינימום השבועי ({1} מתוך {2})", formatHours(min.missing), formatHours(min.hours), formatHours(min.minimum)),
        }
      : null,
    typesTitle: `${t("פילוח לפי סוג")}${jobLabel}`,
    types: w.typeBreakdown.map((x) => ({ key: x.type, text: `${x.count} ${t(x.type)}`, color: getTypeColor(x.type, colors) })),
    daysTitle: `${t("ימי המשמרות")}${jobLabel}`,
    days: w.days.map((d) => ({ date: d.date, shortDate: d.shortDate, type: t(d.type), hours: `${d.hours}${t(" שע׳")}`, color: getTypeColor(shifts[d.date]?.type, colors) })),
    breakText: w.breakDeducted > 0 ? `${w.breakDeducted}${t(" דק׳ הפסקה נוכו השבוע")}` : null,
  };

  return {
    screen: "calendar",
    sections: orderSections(sectionIds, sections),
    month: { key: `${year}-${pad2(month + 1)}`, title: `${t(MONTHS_HEB[month])} ${year}`, hint: t("לחץ לבחירת חודש") },
    weekdays: [t("א׳"), t("ב׳"), t("ג׳"), t("ד׳"), t("ה׳"), t("ו׳"), t("ש׳")],
    weeks,
    legend: [
      { color: colors.orange, label: t("נוספות") },
      { color: colors.purple, label: t("שבת") },
      { color: colors.green, label: t("חופש") },
      { color: colors.red, label: t("מחלה") },
      ...getShiftColorPresets(config).filter((p) => p.label).map((p) => ({ color: p.color, label: p.label })),
    ],
    detail,
    week,
    hoursOnly,
    bottomPad,
    colors,
    words: {
      shiftDetails: t("פרטי משמרת"),
      totalHours: t("סה\"כ שעות"),
      start: t("התחלה"),
      end: t("סיום"),
      type: t("סוג"),
      rate: t("תעריף"),
      overtime: t("פירוט שעות נוספות"),
      notes: t("הערות:"),
      delete: t("מחיקה"),
      edit: t("עדכון"),
      // The arrow from start to end time points the way the text reads.
      arrow: isRTL() ? "arrow-back" : "arrow-forward",
    },
  };
}
