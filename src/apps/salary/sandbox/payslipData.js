/**
 * The payslip simulation as the sandbox screen draws it: the summary, the
 * rows of each section and the words, from payslipFigures (the same numbers
 * as the old sheet). Pure.
 */
import { darkTheme as T } from "../../../shared/theme.js";
import { t } from "../../../shared/i18n";
import { payslipFigures, fmt, pct } from "../utils/payslip.js";
import { monthKeyOf } from "../utils/bonuses.js";
import { formatSalaryCycleRange } from "../utils/salaryCycle.js";
import { buildPocketFlowSalaryLink } from "../utils/pocketflow.js";
import { screenColors } from "./screenData.js";

const money = (n) => (n < 0 ? `−₪${fmt(-n)}` : `₪${fmt(n)}`);

export function payslipScreenData({ visible = false, openKey = 0, shifts = [], config = {}, displayDate, pocket = false, theme = T, today = new Date() }) {
  const C = screenColors(theme);
  const f = payslipFigures({ shifts, config, displayDate });
  const { stats, hourlyRate, travelDaily, isGlobal, extraFunds } = f;
  const period = formatSalaryCycleRange(config, f.date.getMonth(), f.date.getFullYear());

  const income = isGlobal
    ? f.globalRows.map((r) => ({ label: r.label, qty: r.qty, rate: r.rate, amount: money(r.amount) }))
    : f.overtimeTierBreakdown.length > 0
      ? f.overtimeTierBreakdown.map((tier) => ({
          label: tier.multiplier === 1 ? t("שכר יסוד") : t("שעות נוספות {0}%", Math.round(tier.multiplier * 100)),
          qty: t("{0} שע׳", tier.hours.toFixed(2)),
          rate: `₪${fmt(hourlyRate * tier.multiplier)}`,
          amount: money(tier.amount),
        }))
      : [{ label: t("שכר יסוד"), qty: t("{0} שע׳", stats.totalHours), rate: `₪${fmt(hourlyRate)}`, amount: money(f.workGross) }];
  if (stats.travel > 0) income.push({ label: t("נסיעות"), qty: f.travelDays > 0 ? t("{0} ימים", f.travelDays) : "—", rate: travelDaily > 0 ? `₪${fmt(travelDaily)}` : "—", amount: money(stats.travel) });
  if (f.vacationDays > 0 && !isGlobal) income.push({ label: t("ימי חופשה"), qty: t("{0} ימים", f.vacationDays), rate: `₪${fmt(hourlyRate * 8)}`, amount: money(f.vacationPay) });
  if (f.sickDays > 0 && !isGlobal) income.push({ label: t("ימי מחלה"), qty: t("{0} ימים", f.sickDays), rate: stats.sicknessPay > 0 ? `₪${fmt(Math.round(stats.sicknessPay / f.sickDays))}` : "—", amount: money(stats.sicknessPay) });
  f.monthBonuses.forEach((b) => income.push({ label: b.name, qty: "—", rate: "—", amount: money(b.amount) }));

  const deductions = [
    { label: t("מס הכנסה"), note: f.taxNote || null, amount: `−₪${fmt(stats.tax)}` },
    { label: t("ביטוח לאומי"), amount: `−₪${fmt(stats.nationalInsurance)}` },
    { label: t("מס בריאות"), amount: `−₪${fmt(stats.healthTax)}` },
    { label: t("פנסיה עובד ({0}%)", f.pensionPct), amount: `−₪${fmt(stats.pensionEmployee)}` },
    ...extraFunds.filter((x) => x.employee > 0).map((x) => ({ label: t("{0} עובד ({1}%)", x.name, pct(x.employeeRate)), amount: `−₪${fmt(x.employee)}` })),
  ];
  const employer = [
    { label: t("תגמולי מעסיק (6.5%)"), value: `₪${fmt(stats.pensionEmployer)}` },
    { label: t("פיצויים (6%)"), value: `₪${fmt(stats.severanceEmployer)}` },
    ...extraFunds.filter((x) => x.employer > 0).map((x) => ({ label: t("{0} מעסיק ({1}%)", x.name, pct(x.employerRate)), value: `₪${fmt(x.employer)}` })),
  ];
  const info = [
    { label: t("שם העובד"), value: config.userName || "—" },
    { label: t("תקופת שכר"), value: period },
    isGlobal ? { label: t("שכר גלובלי"), value: `₪${fmt(stats.baseSalary)}` } : { label: t("שכר שעתי"), value: `₪${fmt(hourlyRate)}` },
  ];
  if (travelDaily > 0) info.push({ label: t("נסיעות יומי"), value: `₪${fmt(travelDaily)}` });

  const badges = [
    { icon: "briefcase-outline", label: t("משמרות"), value: String(stats.shiftCount), color: C.accent },
    { icon: "time-outline", label: t("שעות"), value: String(stats.totalHours), color: C.green },
  ];
  if (f.vacationDays > 0) badges.push({ icon: "sunny-outline", label: t("חופשה"), value: String(f.vacationDays), color: C.orange });
  if (f.sickDays > 0) badges.push({ icon: "medical-outline", label: t("מחלה"), value: String(f.sickDays), color: C.red });

  const monthKey = monthKeyOf(f.date);
  const final = buildPocketFlowSalaryLink({ amount: 1, monthKey, today }).final;
  return {
    screen: "payslip",
    visible: !!visible,
    openKey,
    colors: { ...C, handle: theme.handle },
    hero: {
      month: `${t("תלוש משכורת לחודש ")}${f.month}/${f.year}`,
      period,
      netLabel: t("נטו לתשלום"),
      net: `₪${fmt(stats.net)}`,
      gross: { label: t("ברוטו"), value: `₪${fmt(f.displayGross)}` },
      deductions: { label: t("ניכויים"), value: `−₪${fmt(f.totalDeductions)}` },
      badges,
    },
    sections: [
      { id: "income", icon: "trending-up-outline", title: t("הכנסות"), total: `₪${fmt(f.displayGross)}`, kind: "table", rows: income, head: [t("תיאור"), t("כמות"), t("תעריף"), t("סכום")] },
      { id: "deductions", icon: "remove-circle-outline", title: t("ניכויים"), total: `−₪${fmt(f.totalDeductions)}`, totalColor: C.red, kind: "deductions", rows: deductions },
      { id: "employer", icon: "business-outline", title: t("הפרשות מעסיק"), subtitle: t("למידע, לא מנוכה מהנטו"), total: `₪${fmt(f.employerTotal)}`, totalColor: C.textSecondary, kind: "pairs", rows: employer },
      { id: "info", icon: "person-outline", title: t("פרטי העובד"), kind: "info", rows: info },
    ],
    pocket: pocket
      ? {
          title: t("שליחת המשכורת ל־PocketFlow"),
          hint: final
            ? t("PocketFlow ייפתח עם הכנסה מוכנה לאישור. אפשר לתקן את הסכום לפי התלוש.")
            : t("החודש עדיין פתוח, ולכן הסכום יישלח כהכנסה צפויה. שליחה נוספת בסוף החודש תעדכן אותה."),
          amount: stats.net > 0 ? String(Math.round(stats.net)) : "",
          placeholder: t("סכום"),
          a11y: t("סכום לשליחה ל־PocketFlow"),
          send: t("שליחה"),
        }
      : null,
    words: {
      title: t("תלוש שכר"),
      actions: t("תלוש וייצוא"),
      full: t("תלוש מלא"),
      excel: t("ייצוא לאקסל"),
      disclaimer: t("סימולציה בלבד — אינו תלוש שכר רשמי"),
    },
  };
}
