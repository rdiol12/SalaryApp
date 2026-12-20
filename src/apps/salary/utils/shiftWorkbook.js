/**
 * The month's shifts and salary summary as spreadsheet sheets (see xlsxWriter.js).
 */
import { parseDateLocal } from "./shiftFilters.js";
import { isTimedShift } from "./shiftUtils.js";
import { t } from "../../../shared/i18n";

const HEBREW_DAYS = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
const bold = (v) => ({ v, bold: true });
const number = (v) => {
  const n = Number(v);
  return isFinite(n) ? n : 0;
};
const displayDate = (iso) => {
  const d = parseDateLocal(iso);
  if (!d || isNaN(d.getTime())) return String(iso || "");
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
};

/**
 * @param shifts   the month's shifts
 * @param stats    result of calculateNetSalary for the same shifts
 * @param title    e.g. "נובמבר 2026"
 * @param jobName  shown on the summary sheet when given
 */
export const buildMonthSheets = ({ shifts, stats, title, jobName }) => {
  const sorted = [...(shifts || [])].sort((a, b) =>
    String(a.date).localeCompare(String(b.date)) || String(a.startTime || "").localeCompare(String(b.startTime || ""))
  );
  const header = ["תאריך", "יום", "סוג", "התחלה", "סיום", "שעות", "אחוז שכר", "תוספת (₪)", "הערות"].map(bold);
  let totalHours = 0;
  let totalBonus = 0;
  const rows = sorted.map((s) => {
    const timed = isTimedShift(s.type);
    const hours = timed ? number(s.totalHours) : 0;
    const bonus = number(s.bonus);
    totalHours += hours;
    totalBonus += bonus;
    const d = parseDateLocal(s.date);
    return [
      displayDate(s.date),
      d && !isNaN(d.getTime()) ? t(HEBREW_DAYS[d.getDay()]) : "",
      s.type || "",
      timed ? s.startTime || "" : "",
      timed ? s.endTime || "" : "",
      timed ? hours : null,
      timed ? number(s.hourlyPercent || 100) : null,
      bonus || null,
      s.notes || "",
    ];
  });
  const shiftSheet = {
    name: t("משמרות"),
    rtl: true,
    widths: [12, 9, 9, 9, 9, 9, 10, 11, 32],
    rows: [header, ...rows, [bold(t("סה״כ")), null, bold(t("{0} רשומות", rows.length)), null, null, bold(totalHours), null, totalBonus ? bold(totalBonus) : null, null]],
  };

  const st = stats || {};
  const line = (label, value) => [label, number(value)];
  const summary = [
    [bold(t("סיכום שכר")), bold(title || "")],
    ...(jobName ? [[t("עבודה"), jobName]] : []),
    [],
    line(t("שעות עבודה"), st.totalHours),
    line(t("מספר משמרות"), st.shiftCount),
    line(t("ברוטו"), st.gross),
    line(t("נסיעות"), st.travel),
    line(t("דמי מחלה"), st.sicknessPay),
    line(t("בונוסים"), st.monthlyBonus),
    [],
    line(t("מס הכנסה"), st.tax),
    line(t("ביטוח לאומי"), st.nationalInsurance),
    line(t("מס בריאות"), st.healthTax),
    line(t("פנסיה (עובד)"), st.pensionEmployee),
    line(t("הפרשות נוספות (עובד)"), st.extraEmployeeTotal),
    [],
    [bold(t("נטו לתשלום")), bold(number(st.net))],
    [],
    [t("סימולציה בלבד — אינו תלוש שכר רשמי")],
  ];
  return [shiftSheet, { name: t("סיכום"), rtl: true, widths: [26, 16], rows: summary }];
};
