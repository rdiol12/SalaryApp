/**
 * The payslip simulation's numbers and its printable HTML, worked out from
 * the month's shifts with the same pay math as the rest of the app. Used by
 * the old payslip sheet and the sandbox one. Pure.
 */
import { shiftPayPercent } from "./shiftUtils.js";
import { calculateNetSalary, describeTaxMode } from "./calculations.js";
import { monthKeyOf } from "./bonuses.js";
import { computeTieredBreakdown } from "./overtimeUtils.js";
import { getHourlyRate } from "./employment.js";
import { formatSalaryCycleRange } from "./salaryCycle.js";
import { t as tr, isRTL } from "../../../shared/i18n";

export const fmt = (n) => (n && isFinite(n) ? Math.round(n).toLocaleString() : "0");
// Bonus names are typed by the user; keep them inert in the HTML payslip.
const escapeHtml = (t) =>
  String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const pct = (rate) => +(rate * 100).toFixed(2);

/** Everything the payslip shows for the month of displayDate. */
export function payslipFigures({ shifts, config, displayDate }) {
  const stats = calculateNetSalary(shifts, config, monthKeyOf(displayDate));
  const taxNote = describeTaxMode(stats);

  const date = displayDate ? new Date(displayDate) : new Date();
  const month = date.getMonth() + 1;
  const year = date.getFullYear();

  const hourlyRate = getHourlyRate(config);
  const travelDaily = Number(config.travelDaily || 0);
  const monthlyBonus = stats.monthlyBonus || 0;
  const monthBonuses = stats.monthBonuses || [];
  const pensionPct = Math.round((config.pensionRate || 0.06) * 100);

  // Base work salary = gross minus travel minus sick pay
  const workGross = Math.max(
    0,
    stats.gross - stats.travel - stats.sicknessPay
  );

  // Overtime tier breakdown — aggregate per multiplier across all work shifts
  const overtimeTierBreakdown = (() => {
    const tierMap = {};
    const workShifts = shifts.filter(
      (s) => s.type === "עבודה" || s.type === "שבת"
    );
    workShifts.forEach((shift) => {
      const hours = Number(shift.totalHours || 0);
      const percent = shiftPayPercent(shift);
      const breakdown = computeTieredBreakdown(hours, hourlyRate, percent, config);
      breakdown.forEach((tier) => {
        const key = String(tier.multiplier);
        if (!tierMap[key]) {
          tierMap[key] = { hours: 0, amount: 0, multiplier: tier.multiplier };
        }
        tierMap[key].hours += tier.hours;
        tierMap[key].amount += tier.amount;
      });
    });
    return Object.values(tierMap).sort((a, b) => a.multiplier - b.multiplier);
  })();

  // Global (monthly salary) worker: base salary, sick-day deduction, paid overtime
  const isGlobal = !!stats.isGlobal;
  const globalRows = isGlobal
    ? [
        {
          label: tr("שכר גלובלי"),
          qty: tr("{0} שע׳", stats.totalHours),
          rate: "—",
          amount: stats.baseSalary,
        },
        ...(stats.sickDeduction > 0
          ? [
              {
                label: tr("ניכוי ימי מחלה"),
                qty: tr("{0} ימים", shifts.filter((s) => s.type === "מחלה").length),
                rate: tr("₪{0}/שע׳", fmt(hourlyRate)),
                amount: -stats.sickDeduction,
              },
            ]
          : []),
        ...(stats.globalOvertimePay > 0
          ? [
              {
                label: tr("שעות נוספות"),
                qty: "—",
                rate: "—",
                amount: stats.globalOvertimePay,
              },
            ]
          : []),
      ]
    : [];

  // Travel days
  const travelDays =
    travelDaily > 0 ? Math.round(stats.travel / travelDaily) : 0;

  // Shift counts and pay by type
  const vacationShifts = shifts.filter((s) => s.type === "חופש");
  const vacationDays = vacationShifts.length;
  const vacationPay = Math.round(vacationShifts.reduce((sum, s) => sum + Number(s.earned || 0), 0));
  const sickShifts = shifts.filter((s) => s.type === "מחלה");
  const sickDays = sickShifts.length;

  // Total deductions
  const extraFunds = stats.extraFunds || [];
  const totalDeductions =
    stats.tax + stats.social + stats.pensionEmployee + (stats.extraEmployeeTotal || 0);

  const employerTotal =
    (stats.pensionEmployer || 0) +
    (stats.severanceEmployer || 0) +
    extraFunds.reduce((sum, f) => sum + (f.employer || 0), 0);

  // Display gross (including bonus)
  const displayGross = stats.gross + monthlyBonus;

  return { stats, taxNote, date, month, year, hourlyRate, travelDaily, monthlyBonus, monthBonuses, pensionPct, workGross, overtimeTierBreakdown, isGlobal, globalRows, travelDays, vacationDays, vacationPay, sickDays, extraFunds, totalDeductions, employerTotal, displayGross };
}

/** The full payslip as an HTML page (the in-app viewer and the shared PDF). */
export function payslipHtml(fig, config) {
  const { stats, taxNote, date, month, year, hourlyRate, travelDaily, monthlyBonus, monthBonuses, pensionPct, workGross, overtimeTierBreakdown, isGlobal, globalRows, travelDays, vacationDays, vacationPay, sickDays, extraFunds, totalDeductions, employerTotal, displayGross } = fig;
    const baseRowsHtml = isGlobal
      ? globalRows.map(r => `
          <tr>
            <td>${r.amount < 0 ? "−" + fmt(-r.amount) : fmt(r.amount)}</td>
            <td>${r.rate}</td>
            <td>${r.qty}</td>
            <td>${r.label}</td>
          </tr>`).join('')
      : overtimeTierBreakdown.length > 0
      ? overtimeTierBreakdown.map(tier => `
          <tr>
            <td>${fmt(tier.amount)}</td>
            <td>₪${fmt(hourlyRate * tier.multiplier)}</td>
            <td>${tier.hours.toFixed(2)} ${tr("שע׳")}</td>
            <td>${tier.multiplier === 1 ? tr("שכר יסוד") : `${tr("שעות נוספות")} ${Math.round(tier.multiplier * 100)}%`}</td>
          </tr>`).join('')
      : `<tr>
          <td>${fmt(workGross)}</td>
          <td>₪${fmt(hourlyRate)}</td>
          <td>${stats.totalHours} ${tr("שע׳")}</td>
          <td>${tr("שכר יסוד")}</td>
        </tr>`;

    const travelRowHtml =
      stats.travel > 0
        ? `<tr>
            <td>${fmt(stats.travel)}</td>
            <td>${travelDaily > 0 ? fmt(travelDaily) : "—"}</td>
            <td>${travelDays > 0 ? travelDays + tr(" ימים") : "—"}</td>
            <td>${tr("נסיעות")}</td>
          </tr>`
        : "";
    const vacationRowHtml =
      vacationDays > 0 && !isGlobal
        ? `<tr>
            <td>${fmt(vacationPay)}</td>
            <td>₪${fmt(hourlyRate * 8)}</td>
            <td>${vacationDays} ${tr("ימים")}</td>
            <td>${tr("ימי חופשה")}</td>
          </tr>`
        : "";
    const sickRowHtml =
      sickDays > 0 && !isGlobal
        ? `<tr>
            <td>${fmt(stats.sicknessPay)}</td>
            <td>—</td>
            <td>${sickDays} ${tr("ימים")}</td>
            <td>${tr("ימי מחלה")}</td>
          </tr>`
        : "";
    const bonusRowHtml = monthBonuses
      .map(
        (b) => `<tr>
            <td>${fmt(b.amount)}</td>
            <td>—</td>
            <td>—</td>
            <td>${escapeHtml(b.name)}</td>
          </tr>`,
      )
      .join("");

    return `<!DOCTYPE html>
<html dir="${isRTL() ? "rtl" : "ltr"}">
<head>
  <meta charset="utf-8">
  <style>
    body { font-family: Arial, sans-serif; direction: ${isRTL() ? "rtl" : "ltr"}; padding: 24px; color: #222; font-size: 14px; }
    h2 { text-align: center; color: #3E8ED0; border-bottom: 2px solid #3E8ED0; padding-bottom: 10px; margin-bottom: 16px; }
    .meta { display: flex; justify-content: space-between; margin: 12px 0; font-size: 13px; background: #F0F5FB; padding: 10px 14px; border-radius: 8px; }
    .section-title { color: #3E8ED0; font-weight: bold; font-size: 13px; margin: 14px 0 6px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
    th { background: #EEF4FB; color: #3E8ED0; padding: 8px; border: 1px solid #ccc; font-size: 12px; text-align: center; }
    td { padding: 8px; border: 1px solid #ddd; font-size: 13px; text-align: center; }
    td:last-child { text-align: ${isRTL() ? "right" : "left"}; }
    .total-row { background: #F0F5FB; font-weight: bold; }
    .deduction { color: #D9534F; }
    .net-box { background: #D9ECFB; border: 2px solid #3E8ED0; border-radius: 10px; padding: 20px; text-align: center; margin: 20px 0; }
    .net-label { font-size: 14px; color: #2D6FA3; font-weight: bold; }
    .net-amount { font-size: 36px; font-weight: 900; color: #3E8ED0; margin: 6px 0; }
    .net-sub { font-size: 12px; color: #6B7280; }
    .employer-section { background: #F9FAFB; border: 1px solid #E1E7EF; border-radius: 8px; padding: 12px; margin-bottom: 12px; }
    .employer-row { display: flex; justify-content: space-between; padding: 4px 0; font-size: 13px; color: #6B7280; border-bottom: 1px solid #E1E7EF; }
    .disclaimer { text-align: center; color: #9AA4B2; font-size: 11px; margin-top: 16px; }
  </style>
</head>
<body>
  <h2>${tr("תלוש משכורת לחודש")} ${month}/${year}</h2>
  <div class="meta">
    <span>${tr("שם")}: <strong>${config.userName || "—"}</strong></span>
    <span>${tr("תקופה")}: ${formatSalaryCycleRange(config, date.getMonth(), date.getFullYear())}</span>
    <span>${isGlobal ? `${tr("שכר גלובלי")}: ₪${fmt(stats.baseSalary)}` : `${tr("שכר שעתי")}: ₪${fmt(hourlyRate)}`}</span>
  </div>

  <div class="section-title">${tr("הכנסות (זכות)")}</div>
  <table>
    <tr>
      <th>${tr("סכום")} ₪</th><th>${tr("תעריף")}</th><th>${tr("כמות")}</th><th>${tr("תיאור")}</th>
    </tr>
    ${baseRowsHtml}
    ${travelRowHtml}
    ${vacationRowHtml}
    ${sickRowHtml}
    ${bonusRowHtml}
    <tr class="total-row">
      <td colspan="3">${tr("סה״כ ברוטו")}</td>
      <td style="color:#3E8ED0">₪${fmt(displayGross)}</td>
    </tr>
  </table>

  <div class="section-title">${tr("ניכויים (חובה)")}</div>
  <table>
    <tr>
      <th>${tr("סכום")} ₪</th><th>${tr("תיאור")}</th>
    </tr>
    <tr>
      <td class="deduction">−₪${fmt(stats.tax)}</td>
      <td>${tr("מס הכנסה")}${taxNote ? `<div style="font-size:10px;color:#888">${taxNote}</div>` : ""}</td>
    </tr>
    <tr>
      <td class="deduction">−₪${fmt(stats.nationalInsurance)}</td>
      <td>${tr("ביטוח לאומי")}</td>
    </tr>
    <tr>
      <td class="deduction">−₪${fmt(stats.healthTax)}</td>
      <td>${tr("מס בריאות")}</td>
    </tr>
    <tr>
      <td class="deduction">−₪${fmt(stats.pensionEmployee)}</td>
      <td>${tr("פנסיה עובד")} (${pensionPct}%)</td>
    </tr>
    ${extraFunds.filter(f => f.employee > 0).map(f => `<tr>
      <td class="deduction">−₪${fmt(f.employee)}</td>
      <td>${f.name} ${tr("עובד")} (${pct(f.employeeRate)}%)</td>
    </tr>`).join("")}
    <tr class="total-row">
      <td style="color:#D9534F">−₪${fmt(totalDeductions)}</td>
      <td>${tr("סה״כ ניכויים")}</td>
    </tr>
  </table>

  <div class="section-title">${tr("הפרשות מעסיק (למידע)")}</div>
  <div class="employer-section">
    <div class="employer-row">
      <span>₪${fmt(stats.pensionEmployer)}</span>
      <span>${tr("תגמולי מעסיק")} (6.5%)</span>
    </div>
    <div class="employer-row">
      <span>₪${fmt(stats.severanceEmployer)}</span>
      <span>${tr("פיצויים")} (6%)</span>
    </div>
    ${extraFunds.filter(f => f.employer > 0).map(f => `<div class="employer-row">
      <span>₪${fmt(f.employer)}</span>
      <span>${f.name} ${tr("מעסיק")} (${pct(f.employerRate)}%)</span>
    </div>`).join("")}
  </div>

  <div class="net-box">
    <div class="net-label">${tr("נטו לתשלום")}</div>
    <div class="net-amount">₪${fmt(stats.net)}</div>
    <div class="net-sub">${tr("ברוטו")} ₪${fmt(displayGross)} − ${tr("ניכויים")} ₪${fmt(totalDeductions)}</div>
  </div>

  <div class="disclaimer">${tr("סימולציה בלבד")} — ${tr("אינו תלוש שכר רשמי")}</div>
</body>
</html>`;
  }
