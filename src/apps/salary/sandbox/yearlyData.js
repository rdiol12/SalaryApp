/**
 * The yearly summary ("שנתי") as the sandbox screen draws it: the cards of
 * YearlyStats with their numbers worked out and their words translated.
 * The math is the same code the old screen runs. Pure.
 */
import { darkTheme as T } from "../../../shared/theme.js";
import { t, getLanguage } from "../../../shared/i18n";
import { HEBREW_MONTHS } from "../utils/shiftFilters.js";
import { computeYearlyStats } from "../utils/yearlyStats.js";
import { estimateAnnualTaxRefund } from "../utils/taxRefund.js";
import { orderSections } from "../../../bayit/engine/sections.js";
import { screenColors } from "./screenData.js";

const fmt = (n) => (n && isFinite(n) ? Math.round(Math.abs(n)).toLocaleString() : "0");

const TAX_LABEL = {
  regular: "מדרגות + נקודות זיכוי",
  secondary: "עבודה נוספת: 47%",
  coordinated: "תיאום מס",
};

/** TaxRefundEstimate's numbers, or null when it shows nothing. */
export function taxRefundCard(fullConfig, shiftsByJob, year, C) {
  const r = fullConfig ? estimateAnnualTaxRefund(fullConfig, shiftsByJob, year) : null;
  if (!r || !r.hasData) return null;
  const isRefund = r.refund >= 0;
  const rows = r.jobs
    .filter((j) => j.monthsWorked > 0)
    .map((j) => ({
      label: t("מס שנוכה: {0} ({1})", j.name, j.taxMode === "regular" ? TAX_LABEL.regular : TAX_LABEL[j.taxMode]),
      value: `₪${fmt(j.withheld)}`,
    }));
  rows.push({ label: t("סה״כ מס שנוכה"), value: `₪${fmt(r.withheld)}`, bold: true });
  const rows2 = [
    { label: t("הכנסה חייבת מכל העבודות"), value: `₪${fmt(r.taxable)}` },
    { label: t("מס לפי מדרגות על ההכנסה המשותפת"), value: `₪${fmt(r.taxBeforeCredits)}` },
    { label: t("נקודות זיכוי ({0} × {1} חודשים)", r.creditPoints, r.months), value: `- ₪${fmt(r.creditPointsValue)}`, negative: true },
  ];
  if (r.pensionCredit > 0) rows2.push({ label: t("זיכוי על הפקדה לפנסיה (35%)"), value: `- ₪${fmt(r.pensionCredit)}`, negative: true });
  rows2.push({ label: t("מס שהיה צריך לשלם"), value: `₪${fmt(r.liability)}`, bold: true });
  return {
    title: t("הערכת החזר מס שנתי"),
    hero: {
      label: isRefund ? t("החזר מס משוער") : t("חוב מס משוער"),
      value: `₪${fmt(r.refund)}`,
      color: isRefund ? C.green : C.red,
      bg: isRefund ? C.greenLight : C.redLight,
      sub: r.months === 12
        ? t("ינואר–דצמבר {0}", year)
        : t("{0}–{1} {2} ({3} חודשים)", HEBREW_MONTHS[r.firstMonth], HEBREW_MONTHS[r.lastMonth], year, r.months),
    },
    rows,
    rows2,
    note:
      t("זוהי הערכה בלבד, לפי המשמרות והשכר שהוזנו באפליקציה ומדרגות המס של 2026. המס בפועל נקבע לפי טופסי 106 מהמעסיקים, וההחזר מתקבל רק לאחר הגשת בקשה (טופס 135) למס הכנסה, עד 6 שנים אחורה. לא נכללים זיכויים ותרומות נוספים, וגם לא החזר ביטוח לאומי.") +
      (r.isPartialYear ? t(" החישוב כולל רק את החודשים שיש עליהם נתונים, ולכן ייתכן שינוי עד סוף השנה.") : "") +
      (!isRefund ? t(" נראה שנוכה פחות מס מהנדרש. כדאי לבדוק תיאום מס כדי לא לצבור חוב.") : ""),
  };
}

/**
 * Everything the yearly screen shows for one year.
 *   year:     the year picked with the arrows (the main app keeps it)
 *   sections: the UI engine's { order, hidden } for the cards
 */
export function yearlyScreenData({
  shifts = {},
  config = {},
  fullConfig = {},
  shiftsByJob = {},
  year,
  calculateEarned = () => 0,
  sections,
  sectionIds,
  bottomPad = 88,
  now = new Date(),
  theme = T,
} = {}) {
  const C = screenColors(theme);
  const en = getLanguage() === "en";
  const y = year || now.getFullYear();
  const { monthlySummaries, yearlyTotals, bestMonth } = computeYearlyStats(shifts, config, y, calculateEarned);
  const maxNet = Math.max(...monthlySummaries.map((s) => s.net), 1);
  const worked = monthlySummaries.filter((s) => s.shiftCount > 0);
  const newestFirst = monthlySummaries.slice().reverse();
  const empty = worked.length === 0;

  return {
    screen: "yearly",
    colors: C,
    bottomPad,
    sections: orderSections(sectionIds, sections),
    // Left arrow then right arrow. In Hebrew the next year is on the left,
    // as the old screen had it; in English it is on the right.
    year: {
      label: String(y),
      arrows: en
        ? [{ offset: -1, icon: "chevron-back" }, { offset: 1, icon: "chevron-forward" }]
        : [{ offset: 1, icon: "chevron-back" }, { offset: -1, icon: "chevron-forward" }],
    },
    cards: {
      total: {
        title: t("סיכום שנתי"),
        net: `₪${yearlyTotals.net.toLocaleString()}`,
        sub: t("נטו כולל"),
        // Gross at the top left, as the old grid had it.
        stats: [
          { label: t("ברוטו"), value: `₪${yearlyTotals.gross.toLocaleString()}`, icon: "cash-outline" },
          { label: t("שעות"), value: yearlyTotals.hours.toFixed(0), icon: "time-outline" },
          { label: t("משמרות"), value: yearlyTotals.count.toString(), icon: "calendar-outline" },
          {
            label: t("ממוצע חודשי"),
            value: `₪${yearlyTotals.count > 0 ? Math.round(yearlyTotals.net / (worked.length || 1)).toLocaleString() : 0}`,
            icon: "trending-up-outline",
          },
        ],
        best: bestMonth && bestMonth.net > 0 ? `${t("החודש הכי טוב: ")}${bestMonth.label} (₪${bestMonth.net.toLocaleString()})` : null,
      },
      taxRefund: taxRefundCard(fullConfig, shiftsByJob, y, C),
      netByMonth: {
        title: t("נטו לפי חודש"),
        rows: newestFirst.map((item) => {
          const hasData = item.shiftCount > 0;
          const current = item.month === now.getMonth() && item.year === now.getFullYear();
          return {
            key: `${item.year}-${item.month}`,
            label: en ? t(item.label).slice(0, 3) : item.label,
            amount: hasData ? `₪${item.net.toLocaleString()}` : "-",
            hasData,
            current,
            width: item.net > 0 ? Math.max((item.net / maxNet) * 100, 3) : 0,
          };
        }),
      },
      monthDetails: {
        title: t("פירוט חודשי"),
        months: newestFirst
          .filter((item) => item.shiftCount > 0)
          .map((item) => ({
            month: item.month,
            title: `${item.label} ${item.year}`,
            net: `₪${item.net.toLocaleString()}`,
            stats: [
              { label: t("ברוטו"), value: `₪${item.gross.toLocaleString()}` },
              { label: t("שעות"), value: item.hours.toFixed(1) },
              { label: t("משמרות"), value: item.shiftCount.toString() },
              { label: t("מס"), value: `₪${item.tax.toLocaleString()}`, color: C.red },
            ],
          })),
        empty: empty ? `${t("אין נתונים לשנת ")}${y}` : null,
      },
    },
  };
}

/** The month's summary the share button sends (generateMonthlyReport's input). */
export function yearlyMonthSummary({ shifts, config, year, month, calculateEarned }) {
  return computeYearlyStats(shifts, config, year, calculateEarned).monthlySummaries[month] || null;
}
