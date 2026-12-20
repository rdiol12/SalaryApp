import { parseDateLocal } from "./shiftFilters.js";
import { isRestDay } from "./holidays.js";
import { t } from "../../../shared/i18n";

// Hebrew Type Constants
export const TYPE_WORK = "עבודה";
export const TYPE_SABBATH = "שבת";
export const TYPE_SICK = "מחלה";
export const TYPE_VACATION = "חופש";

export const SHIFT_TYPES = [
  {
    label: "עבודה",
    value: TYPE_WORK,
    icon: "briefcase-outline",
    color: "#3E8ED0",
  },
  {
    label: "שבת",
    value: TYPE_SABBATH,
    icon: "sunny-outline",
    color: "#F1C40F",
  },
  {
    label: "מחלה",
    value: TYPE_SICK,
    icon: "medical-outline",
    color: "#D9534F",
  },
  {
    label: "חופש",
    value: TYPE_VACATION,
    icon: "airplane-outline",
    color: "#2FA84F",
  },
];

export const PRESETS = [
  { label: "בוקר", start: "08:00", end: "16:00" },
  { label: "צהריים", start: "15:00", end: "23:00" },
  { label: "לילה", start: "23:00", end: "07:00" },
  { label: "רגיל", start: "08:00", end: "17:00" },
];

export const isTimedShift = (type) =>
  type === TYPE_WORK || type === TYPE_SABBATH;

export const computeTotalHours = (startStr, endStr) => {
  if (!startStr || !endStr) return "0.00";
  const [sh, sm] = startStr.split(":").map(Number);
  const [eh, em] = endStr.split(":").map(Number);
  if ([sh, sm, eh, em].some((n) => Number.isNaN(n))) return "0.00";
  let diff = eh * 60 + em - (sh * 60 + sm);
  if (diff < 0) diff += 24 * 60;
  return (diff / 60).toFixed(2);
};

export const applyPreset = (preset, shift) => {
  const next = { ...shift, startTime: preset.start, endTime: preset.end };
  next.totalHours = computeTotalHours(next.startTime, next.endTime);
  return next;
};

export const applyTemplate = (tpl, shift) => {
  const nextType = tpl.type || shift.type;

  if (nextType === TYPE_SICK || nextType === TYPE_VACATION) {
    return {
      ...shift,
      type: nextType,
      startTime: "08:00",
      endTime: "16:00",
      totalHours: "8.00",
      hourlyPercent: tpl.hourlyPercent || shift.hourlyPercent,
      bonus: tpl.bonus || shift.bonus,
    };
  }

  const next = {
    ...shift,
    startTime: tpl.startTime || shift.startTime,
    endTime: tpl.endTime || shift.endTime,
    type: nextType,
    hourlyPercent: tpl.hourlyPercent || shift.hourlyPercent,
    bonus: tpl.bonus || shift.bonus,
  };
  next.totalHours = computeTotalHours(next.startTime, next.endTime);
  return next;
};

export const formatTime = (d) => {
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
};

/** Pay percent for work on Shabbat or a holiday (שעות מנוחה שבועית). */
export const REST_DAY_PERCENT = 150;

/**
 * Share of the hourly rate a shift is paid at (1 = 100%).
 * A work shift on Saturday or an Israeli holiday, and any shift marked שבת,
 * is paid at least 150%. A higher percent set on the shift (e.g. from a
 * template) wins.
 */
export const shiftPayPercent = (shift, dateStr = shift?.date) => {
  const set = Number(shift?.hourlyPercent || 100);
  const restDay =
    shift?.type === TYPE_SABBATH ||
    (shift?.type === TYPE_WORK && isRestDay(dateStr));
  return (restDay ? Math.max(set, REST_DAY_PERCENT) : set) / 100;
};

/**
 * Joins a second shift into a day that already has one (shifts are kept one
 * per day per job). Hours are added up; the day runs from the earlier start
 * to the later end; the added shift's times go into the notes so nothing is
 * lost. Bonuses are added up too.
 */
export const mergeShifts = (existing, added) => {
  const hours =
    Number(existing?.totalHours || 0) + Number(added?.totalHours || 0);
  const span = `${added.startTime || "?"}-${added.endTime || "?"}`;
  const note = t("משמרת נוספת {0} ({1} ש')", span, Number(added.totalHours || 0).toFixed(2));
  const notes = [existing?.notes, added?.notes, note]
    .filter((n) => n && String(n).trim())
    .join("\n");
  const bonus = Number(existing?.bonus || 0) + Number(added?.bonus || 0);
  const earlier = (a, b) => (!a ? b : !b ? a : a <= b ? a : b);
  return {
    ...existing,
    type: isTimedShift(existing?.type) ? existing.type : added.type,
    startTime: earlier(existing?.startTime, added.startTime),
    endTime: added.endTime || existing?.endTime,
    totalHours: hours.toFixed(2),
    bonus: String(bonus),
    notes,
  };
};

/** Hours above which a clocked shift was probably not ended in time. */
export const LONG_SHIFT_HOURS = 16;
