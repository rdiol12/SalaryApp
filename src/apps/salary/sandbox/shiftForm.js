/**
 * The add shift and shift details sheets as the sandbox screen draws them.
 * The main app keeps the shift being edited (the "draft") and changes it
 * with the same rules as the old sheets (AddShiftModal, ShiftDetailsModal);
 * the screen only sends what the user did. Pure.
 *
 * mode: "add" (the quick add sheet) or "details" (edit, and add from the
 * calendar's day).
 */
import { darkTheme as T } from "../../../shared/theme.js";
import { t } from "../../../shared/i18n";
import { parseDateLocal, formatDateLocal } from "../utils/shiftFilters.js";
import {
  TYPE_WORK,
  TYPE_SICK,
  TYPE_VACATION,
  SHIFT_TYPES,
  PRESETS,
  isTimedShift,
  computeTotalHours,
  applyPreset,
  applyTemplate,
} from "../utils/shiftUtils.js";
import { SHIFT_COLOR_PALETTE, getShiftColorPresets, getShiftColorLabel } from "../utils/shiftColors.js";
import { computeTieredBreakdown } from "../utils/overtimeUtils.js";
import { getHourlyRate, isGlobalWorker } from "../utils/employment.js";
import { shiftPayPercent } from "../utils/shiftUtils.js";
import { getCustomFields } from "../../../bayit/engine/customFields.js";
import { screenColors } from "./screenData.js";

const isDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
const isTime = (s) => typeof s === "string" && /^\d{1,2}:\d{2}$/.test(s);
const isColor = (c) => typeof c === "string" && /^#[0-9A-Fa-f]{6}$/.test(c);

/** What the sheet starts with, as the old sheets set it when they opened. */
export function initialShiftDraft({ mode, existingData, date, config, today = new Date() }) {
  const day = date && isDate(date) ? formatDateLocal(parseDateLocal(date)) : formatDateLocal(today);
  if (mode === "add") {
    return {
      date: day,
      shift: { startTime: "08:00", endTime: "17:00", type: TYPE_WORK, bonus: "0", hourlyPercent: "100", totalHours: "9.00", notes: "" },
      colorLabel: "",
      receiptImage: null,
      attachedFile: null,
    };
  }
  let shift;
  let colorLabel = "";
  if (existingData) {
    const baseType = existingData.type || TYPE_WORK;
    if (baseType === TYPE_SICK || baseType === TYPE_VACATION) {
      shift = { notes: "", bonus: "0", hourlyPercent: "100", ...existingData, type: baseType, startTime: "08:00", endTime: "16:00", totalHours: "8.00" };
    } else {
      const startTime = existingData.startTime || "08:00";
      const endTime = existingData.endTime || "17:00";
      const totalHours = computeTotalHours(startTime, endTime) || existingData.totalHours || "0.00";
      shift = { notes: "", bonus: "0", hourlyPercent: "100", ...existingData, startTime, endTime, totalHours };
    }
    colorLabel = getShiftColorLabel(config, existingData.color);
  } else {
    shift = { startTime: "08:00", endTime: "17:00", totalHours: computeTotalHours("08:00", "17:00"), type: TYPE_WORK, bonus: "0", notes: "", hourlyPercent: "100" };
  }
  return {
    date: day,
    shift,
    colorLabel,
    receiptImage: existingData?.receiptImage || null,
    attachedFile: existingData?.attachedFile || null,
  };
}

/**
 * One thing the user did on the sheet. Returns the new draft, or the same
 * draft when the action is not one of these (or its values are not valid).
 */
export function applyShiftAction(draft, action, args = {}, { mode, config, templates = [], presets = PRESETS } = {}) {
  const shift = draft.shift;
  const set = (s) => ({ ...draft, shift: s });
  switch (action) {
    case "shiftDate":
      return isDate(args.date) ? { ...draft, date: args.date } : draft;
    case "shiftType": {
      if (!SHIFT_TYPES.some((x) => x.value === args.type)) return draft;
      if (mode !== "add" && (args.type === TYPE_SICK || args.type === TYPE_VACATION)) {
        return set({ ...shift, type: args.type, startTime: "08:00", endTime: "16:00", totalHours: "8.00" });
      }
      return set({ ...shift, type: args.type });
    }
    case "shiftTime": {
      if (!["startTime", "endTime"].includes(args.field) || !isTime(args.time)) return draft;
      const next = { ...shift, [args.field]: args.time };
      next.totalHours = mode === "add" ? computeTotalHours(next.startTime, next.endTime) : computeTotalHours(next.startTime, next.endTime) || next.totalHours;
      return set(next);
    }
    case "shiftPreset": {
      const p = (presets || [])[Number(args.index)];
      return p ? set(applyPreset(p, shift)) : draft;
    }
    case "shiftTemplate": {
      const tpl = (templates || []).find((x) => x.id === args.id);
      return tpl ? set(applyTemplate(tpl, shift)) : draft;
    }
    case "shiftText": {
      const value = String(args.value ?? "").slice(0, 2000);
      if (args.field === "bonus" || args.field === "notes") return set({ ...shift, [args.field]: value });
      const key = typeof args.field === "string" && args.field.startsWith("custom.") ? args.field.slice(7) : null;
      if (key && getCustomFields(config).some((f) => f.key === key)) {
        return set({ ...shift, custom: { ...(shift.custom || {}), [key]: value.replace(/[^0-9.\-]/g, "") } });
      }
      return draft;
    }
    case "shiftColor": {
      const color = args.color == null ? null : String(args.color).toUpperCase();
      if (color !== null && !isColor(color)) return draft;
      return { ...draft, shift: { ...shift, color: color || undefined }, colorLabel: color ? String(args.label ?? "").slice(0, 20) : "" };
    }
    case "shiftRemoveImage":
      return { ...draft, receiptImage: null };
    case "shiftRemoveFile":
      return { ...draft, attachedFile: null };
    default:
      return draft;
  }
}

/** What "שמור" / "הוסף" hands to onSave: [date, shift], as the old sheets did. */
export function shiftToSave(draft, mode) {
  const { shift, receiptImage, attachedFile, colorLabel } = draft;
  if (mode === "add") {
    const totalHours = isTimedShift(shift.type) ? computeTotalHours(shift.startTime, shift.endTime) : "8.00";
    return [draft.date, { ...shift, totalHours: Number(totalHours).toFixed(2), notes: shift.notes || "", receiptImage, attachedFile, colorLabel: shift.color ? colorLabel : undefined }];
  }
  const totalHours = isTimedShift(shift.type) ? computeTotalHours(shift.startTime, shift.endTime) || shift.totalHours || "0.00" : "8.00";
  return [draft.date, { ...shift, totalHours, receiptImage, attachedFile, colorLabel: shift.color ? colorLabel : undefined }];
}

/** EarningsBreakdown's rows for the draft. */
function breakdownRows(draft, config) {
  const rate = getHourlyRate(config);
  const hoursOnly = isGlobalWorker(config);
  const percent = shiftPayPercent(draft.shift, draft.date);
  const rows = computeTieredBreakdown(Number(draft.shift.totalHours || 0), rate, percent, config);
  return rows.map((b) => ({
    amount: hoursOnly ? null : `₪${Math.round(b.amount)}`,
    details: `${b.to === null ? t("מעל {0}", b.from) : `${b.from}–${b.to}`}${t(" שעות ·")} ${Math.round(b.multiplier * 100)}%`,
    hours: `${b.hours.toFixed(2)}${t(" שעות")}`,
  }));
}

/** Everything the sheet shows. */
export function shiftScreenData({ mode = "details", visible = false, openKey = 0, draft, config = {}, templates = [], presets = PRESETS, theme = T }) {
  const C = screenColors(theme);
  const d = draft || initialShiftDraft({ mode, config });
  const shift = d.shift;
  const saved = getShiftColorPresets(config);
  const color = shift.color ? String(shift.color).toUpperCase() : null;
  // Saved tags, plus the shift's own tag when it is new (not saved yet).
  const tags = color && !saved.some((x) => x.color === color)
    ? [...saved, { color, label: d.colorLabel }]
    : saved.map((x) => (x.color === color ? { color, label: d.colorLabel } : x));
  const used = new Set(tags.map((x) => x.color));
  return {
    screen: "shift",
    mode,
    visible: !!visible,
    openKey,
    colors: { ...C, handle: theme.handle, gradient: theme.gradients?.accent || [C.accent, C.accentDark], isDark: !!theme.isDark },
    jobName: config.hasMultipleJobs ? config.jobName || null : null,
    date: d.date,
    shift: {
      type: shift.type,
      typeLabel: shift.type,
      startTime: shift.startTime,
      endTime: shift.endTime,
      bonus: String(shift.bonus ?? ""),
      notes: String(shift.notes ?? ""),
      custom: shift.custom || {},
      timed: isTimedShift(shift.type),
      info: shift.type === TYPE_VACATION ? t("חופשה מחושבת כברירת מחדל כ-8 שעות.") : t("מחלה מחושבת לפי חוק (יום 1: 0%, ימים 2-3: 50%, מיום 4: 100%)."),
    },
    types: SHIFT_TYPES.map((x) => ({ value: x.value, label: t(x.label) })),
    presets: (presets || []).map((p, index) => ({ index, label: p.label, sub: `${p.start} - ${p.end}` })),
    templates: (templates || []).map((x) => ({ id: x.id, name: x.name })),
    tags: { color, list: tags.map((x) => ({ color: x.color, label: x.label || t("ללא שם") , name: x.label })), free: SHIFT_COLOR_PALETTE.find((c) => !used.has(c)) || SHIFT_COLOR_PALETTE[0], swatches: [...new Set([...saved.map((x) => x.color), ...SHIFT_COLOR_PALETTE])].slice(0, 7) },
    customFields: getCustomFields(config).map((f) => ({ key: f.key, label: f.kind === "currency" ? `${f.label} (₪)` : f.label })),
    breakdown: mode === "add" ? null : breakdownRows(d, config),
    receiptImage: d.receiptImage || null,
    attachedFile: d.attachedFile ? { name: d.attachedFile.name || "document.pdf" } : null,
    words: {
      cancel: t("ביטול"),
      title: mode === "add" ? t("הוספת משמרת") : t("פרטי משמרת"),
      save: mode === "add" ? t("הוסף") : t("שמור"),
      dayDetails: t("פרטי יום העבודה"),
      shiftDate: t("תאריך המשמרת"),
      date: t("תאריך"),
      shiftType: t("סוג משמרת"),
      type: t("סוג"),
      bonus: t("בונוס / טיפים (₪)"),
      colorTitle: t("צבע ומשמעות"),
      times: mode === "add" ? t("זמנים") : t("זמני עבודה"),
      start: t("זמן התחלה"),
      end: t("זמן סיום"),
      done: t("סיום"),
      pay: t("פירוט שכר"),
      overtime: t("שעות נוספות"),
      noOvertime: t("אין שעות נוספות"),
      extraFields: t("שדות נוספים"),
      notesTitle: t("הערות מהשטח"),
      notesPlaceholder: t("כתוב הערות למשמרת..."),
      duplicate: t("שכפל משמרת לתאריך אחר"),
      dupTitle: t("בחר תאריך לשכפול"),
      dupNow: t("שכפל כעת"),
      attachments: t("קבלה / צרופות"),
      addReceipt: t("צרף צילום קבלה"),
      receiptAdded: t("תמונה צורפה בהצלחה"),
      addPdf: t("צרף קובץ PDF"),
      fileHint: t("לחץ לפתיחה · לחץ לחיצה ארוכה לשיתוף"),
      open: t("פתח"),
      share: t("שתף"),
      none: t("ללא"),
      newTag: t("חדש"),
      tagHint: t("לחיצה ארוכה על תגית משנה את השם שלה"),
      holdHint: t("החזק צבע 4 שניות לאפשרויות נוספות"),
      less: t("פחות אפשרויות"),
      tagPlaceholder: t("שם, למשל: לילה, אירוע"),
      add: t("הוסף"),
      update: t("עדכן"),
    },
  };
}
