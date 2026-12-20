/**
 * The monthly summary ("חודשי") as the sandbox screen draws it: every card
 * of AdvancedStats with its numbers worked out and its words translated.
 * The pay math is the same code the old screen runs. Pure.
 */
import { darkTheme as T } from "../../../shared/theme.js";
import { t } from "../../../shared/i18n";
import { calculateNetSalary, predictEOM, describeTaxMode } from "../utils/calculations.js";
import { getFilteredShiftsForMonth } from "../utils/shiftFilters.js";
import { getSalaryCycleRange, getSalaryMonthOf, formatSalaryCycleRange } from "../utils/salaryCycle.js";
import { computeDailyTarget, formatHoursMinutes } from "../utils/dailyTarget.js";
import { calculateAllJobsSummary, getJobs, getJobConfig } from "../utils/jobs.js";
import { monthKeyOf } from "../utils/bonuses.js";
import { isGlobalWorker, getStandardMonthlyHours } from "../utils/employment.js";
import { isNightHoursCounted, formatHours } from "../utils/workHours.js";
import { weeklyChartData, normalizeSeries } from "../utils/statCharts.js";
import { orderSections } from "../../../bayit/engine/sections.js";
import { screenColors } from "./screenData.js";

const money = (n) => (n && isFinite(n) ? Math.round(n).toLocaleString() : "0");

/** GoalProgressBar's numbers. */
function goalBar(current, goal, label, unit, C) {
  const goalNum = parseFloat(goal) || 1;
  const progress = Math.min(current / goalNum, 1);
  return {
    label,
    progress: isFinite(progress) && progress > 0 ? progress : 0,
    percent: `${Math.round((isFinite(progress) ? progress : 0) * 100)}%`,
    color: progress >= 1 ? C.green : C.accent,
    current: `${unit}${money(current)}`,
    goal: `${t("מתוך ")}${unit}${money(goalNum)}`,
  };
}

/** TaxBracketVisualizer's numbers, or null when it shows nothing. */
export function taxBracketCard(stats) {
  const taxInfo = stats?.taxInfo;
  if (!taxInfo || !taxInfo.taxable) return null;
  const pct = (r) => `${Math.round((r || 0) * 1000) / 10}%`;
  if (stats.taxMode && stats.taxMode !== "regular") {
    const label = stats.taxMode === "coordinated" ? t(" (תיאום מס)") : t(" (עבודה נוספת)");
    const threshold = stats.coordinationThreshold;
    if (!(threshold > 0)) {
      return { title: t("שיעור מס: {0}{1}", pct(stats.flatTaxRate), label), progress: 1, footer: t("שיעור קבוע על כל ההכנסה מעבודה זו") };
    }
    const used = stats.coordinationUsed ?? taxInfo.taxable;
    const above = used > threshold;
    return {
      title: t("שיעור מס: {0}{1}", pct(above ? stats.coordinationAboveRate : stats.flatTaxRate), label),
      progress: Math.min(used / threshold, 1),
      footer: above
        ? t("הברוטו המצטבר (₪{0}) עבר את ₪{1}: {2} על מה שמעל", Math.round(used).toLocaleString(), Math.round(threshold).toLocaleString(), pct(stats.coordinationAboveRate))
        : t("מצטבר ₪{0} מתוך ₪{1}. עוד ₪{2} עד {3} מס", Math.round(used).toLocaleString(), Math.round(threshold).toLocaleString(), Math.round(threshold - used).toLocaleString(), pct(stats.coordinationAboveRate)),
    };
  }
  const { taxable, currentBracketIndex, nextBracketLimit, brackets } = taxInfo;
  const current = brackets[currentBracketIndex] || brackets[brackets.length - 1];
  const currentLimit = brackets[currentBracketIndex - 1]?.limit || 0;
  const hasNext = nextBracketLimit && isFinite(nextBracketLimit);
  const range = hasNext ? nextBracketLimit - currentLimit : 1;
  return {
    title: `${t("מדרגת מס נוכחית: ")}${current.rate * 100}%`,
    progress: hasNext ? Math.max(0, Math.min((taxable - currentLimit) / (range || 1), 1)) : 1,
    footer: hasNext
      ? t("עוד ₪{0} למדרגה הבאה ({1}%)", money(nextBracketLimit - taxable), Math.round((brackets[currentBracketIndex + 1]?.rate || 0) * 100))
      : t("הגעת למדרגת המס הגבוהה ביותר המחושבת"),
  };
}

/** ComparisonInsight's numbers, or null. */
function comparisonCard(current, previous, C) {
  if (!previous || previous.net === 0) return null;
  const netDiff = ((current.net - previous.net) / previous.net) * 100;
  const prevHours = Number(previous.totalHours);
  const hoursDiff = prevHours === 0 ? 0 : ((Number(current.totalHours) - prevHours) / prevHours) * 100;
  const better = netDiff >= 0;
  return {
    title: t("השוואה לחודש קודם"),
    items: [
      { label: t("הכנסה נטו"), value: `${better ? "+" : ""}${netDiff.toFixed(1)}%`, color: better ? C.green : C.red, icon: better ? "trending-up" : "trending-down" },
      { label: t("שעות עבודה"), value: `${hoursDiff >= 0 ? "+" : ""}${hoursDiff.toFixed(1)}%`, color: C.accent, icon: null },
    ],
    summary: better
      ? t("שיפור של ₪{0} בהכנסה", money(current.net - previous.net))
      : t("ירידה של ₪{0} בהכנסה", money(previous.net - current.net)),
  };
}

/** StatCharts' series. */
function chartsCard(title, shifts, config, hoursOnly, C) {
  const { weeklyLabels, weeklyEarned, weeklyOvertime, typeCounts } = weeklyChartData(shifts, config, hoursOnly);
  return {
    title,
    lineTitle: hoursOnly ? t("שעות שבועיות") : t("שכר שבועי"),
    line: normalizeSeries(weeklyLabels, weeklyEarned),
    barTitle: t("שעות נוספות לפי שבוע"),
    bar: normalizeSeries(weeklyLabels, weeklyOvertime),
    pieTitle: t("התפלגות סוגי משמרות"),
    pie: [
      { name: t("עבודה"), count: typeCounts.עבודה, color: C.accent },
      { name: t("שבת"), count: typeCounts.שבת, color: C.orange },
      { name: t("מחלה"), count: typeCounts.מחלה, color: C.red },
      { name: t("חופש"), count: typeCounts.חופש, color: C.green },
    ].filter((p) => p.count > 0),
    empty: t("אין נתונים להצגה"),
  };
}

const TAX_LABEL = "מס רגיל + נקודות זיכוי";

/** AllJobsSummary's numbers (only with more than one job), or null. */
export function allJobsCard(fullConfig, shiftsByJob, displayDate, summary) {
  const s = summary || (getJobs(fullConfig).length > 1 && displayDate ? calculateAllJobsSummary(fullConfig, shiftsByJob, displayDate) : null);
  if (!s) return null;
  const { jobs, total } = s;
  const row = (label, value, negative = false, bold = false) => ({ label, value, negative, bold });
  return {
    title: t("כל העבודות"),
    show: t("הצג פירוט"),
    hide: t("הסתר פירוט"),
    jobs: jobs.map((j) => {
      const deductions = j.stats.tax + j.stats.social + j.stats.pensionEmployee + j.stats.extraEmployeeTotal;
      return {
        id: j.id,
        name: `${j.name}${j.isPrimary ? t(" · ראשית") : ""}`,
        net: `₪${money(j.stats.net)}`,
        meta:
          `${formatSalaryCycleRange(getJobConfig(fullConfig, j.id), displayDate.getMonth(), displayDate.getFullYear())} · ` +
          `${j.stats.shiftCount}${t(" משמרות · ")}${j.stats.totalHours}${t(" שעות · ברוטו ₪")}${money(j.stats.gross + j.stats.monthlyBonus)}${t(" · ניכויים ₪")}${money(deductions)}`,
        warning:
          j.payBasis.amount <= 0
            ? t(
                "לא הוגדר {0} לעבודה הזו, ולכן השעות לא מחושבות. היכנס להגדרות, בחר את \"{1}\" ב\"העבודות שלי\" ומלא את השכר.",
                t(j.payBasis.type === "global" ? "שכר חודשי" : "שכר שעתי"),
                j.name,
              )
            : null,
        taxLabel: t(describeTaxMode(j.stats) || TAX_LABEL),
        rows: [
          row(
            j.payBasis.type === "global" ? t("שכר גלובלי (הגדרה)") : t("שכר שעתי (הגדרה)"),
            j.payBasis.type === "global" ? t("₪{0} לחודש", money(j.payBasis.amount)) : t("₪{0} לשעה", j.payBasis.amount),
          ),
          row(t("ברוטו (כולל נסיעות)"), `₪${money(j.stats.gross + j.stats.monthlyBonus)}`),
          row(t("מתוכם נסיעות"), `₪${money(j.stats.travel)}`),
          row(t("מתוכם בונוסים"), `₪${money(j.bonuses)}`),
          ...(j.stats.monthBonuses || []).map((b) => row(`  • ${b.name}`, `₪${money(b.amount)}`)),
          row(t("מס הכנסה"), `- ₪${money(j.stats.tax)}`, true),
          row(t("ביטוח לאומי"), `- ₪${money(j.stats.nationalInsurance)}`, true),
          row(t("מס בריאות"), `- ₪${money(j.stats.healthTax)}`, true),
          ...(j.stats.pensionEmployee > 0 ? [row(t("פנסיה (חלק העובד)"), `- ₪${money(j.stats.pensionEmployee)}`, true)] : []),
          ...(j.stats.extraFunds || []).filter((f) => f.employee > 0).map((f) => row(t("{0} (חלק העובד)", f.name), `- ₪${money(f.employee)}`, true)),
          row(t("סה״כ ניכויים"), `- ₪${money(deductions)}`, true, true),
        ],
      };
    }),
    total: {
      label: t("סה״כ נטו מכל העבודות"),
      net: `₪${money(total.net)}`,
      meta: `${total.shiftCount}${t(" משמרות · ")}${total.totalHours.toFixed(1)}${t(" שעות")}`,
      rows: [
        row(t("ברוטו כולל"), `₪${money(total.gross + jobs.reduce((x, j) => x + j.stats.monthlyBonus, 0))}`),
        row(t("נסיעות"), `₪${money(total.travel)}`),
        row(t("בונוסים"), `₪${money(total.bonuses)}`),
        row(t("מס הכנסה"), `- ₪${money(total.tax)}`, true),
        row(t("ביטוח לאומי"), `- ₪${money(jobs.reduce((x, j) => x + j.stats.nationalInsurance, 0))}`, true),
        row(t("מס בריאות"), `- ₪${money(jobs.reduce((x, j) => x + j.stats.healthTax, 0))}`, true),
        row(t("פנסיה וקרנות"), `- ₪${money(total.pension)}`, true),
        row(t("שעות / משמרות"), `${total.totalHours.toFixed(1)} / ${total.shiftCount}`),
      ],
    },
    note: t("כל מעסיק מנכה מס וביטוח לאומי לפי השכר אצלו. בסוף השנה ייתכן הפרש מול מס הכנסה וביטוח לאומי."),
  };
}

export function monthlyScreenData({
  monthlyShifts = [],
  shifts = {},
  config = {},
  fullConfig = {},
  shiftsByJob = {},
  displayDate = new Date(),
  calculateEarned = () => 0,
  allJobs = false,
  sections,
  sectionIds,
  chartWidth = 290,
  bottomPad = 88,
  now = new Date(),
  theme = T,
} = {}) {
  const C = screenColors(theme);
  const base = {
    screen: "monthly",
    colors: C,
    bottomPad,
    chartWidth,
    sections: orderSections(sectionIds, sections),
    words: { payslipButton: t("צפה בסימולציית תלוש מלאה") },
  };
  const month = displayDate.getMonth();
  const year = displayDate.getFullYear();
  const cycle = getSalaryCycleRange(config, month, year);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysLeft = today > cycle.end ? 0 : today < cycle.start ? cycle.days : Math.round((cycle.end - today) / 86400000) + 1;
  const isCurrentMonth = today >= cycle.start && today <= cycle.end;
  // Shifts first: in Hebrew that puts hours at the left, as the old card had them.
  const quick = (hours, count) => [
    { value: String(count), label: t("משמרות") },
    { value: String(hours), label: t("שעות") },
  ];

  // "כל העבודות" chip: what reaches the bank from every job.
  const allSummary = allJobs && getJobs(fullConfig).length > 1 ? calculateAllJobsSummary(fullConfig, shiftsByJob, displayDate) : null;
  if (allSummary) {
    const { total } = allSummary;
    const prevDate = new Date(year, month - 1, 1);
    const prev = calculateAllJobsSummary(fullConfig, shiftsByJob, prevDate);
    const allGoal = Number(fullConfig?.monthlyGoal ?? config.monthlyGoal) || 0;
    const allRemaining = Math.max(allGoal - total.net, 0);
    const allShifts = allSummary.jobs.flatMap((j) => j.shifts.map((s) => ({ ...s, _config: j.config })));
    return {
      ...base,
      mode: "all",
      title: t("סיכום כל העבודות"),
      cards: {
        net: {
          label: t("נטו משוער לבנק · כל העבודות"),
          value: `₪${money(total.net)}`,
          sub: allSummary.jobs.map((j) => `${j.name} ₪${money(j.stats.net)}`).join(" · "),
          quick: quick(Math.round(total.totalHours * 100) / 100, total.shiftCount),
        },
        allJobs: allJobsCard(fullConfig, shiftsByJob, displayDate, allSummary),
        comparison: prev.total.shiftCount > 0 ? comparisonCard(total, prev.total, C) : null,
        goal: {
          title: t("יעד חודשי · כל העבודות"),
          bar: goalBar(total.net, allGoal, t("התקדמות ליעד"), "₪", C),
          rows: [{ text: t("נותרו"), value: `₪${money(allRemaining)}` }],
          meta: [`${t("ימים נותרו: ")}${daysLeft}`, `${t("נדרש ליום: ₪")}${money(daysLeft > 0 ? Math.ceil(allRemaining / daysLeft) : 0)}`],
        },
        charts: allShifts.length
          ? chartsCard(t("גרפים חודשיים · כל העבודות"), allShifts, config, allSummary.jobs.some((j) => isGlobalWorker(j.config)), C)
          : null,
        employer: {
          title: t("הפרשות מעסיק · כל העבודות"),
          rows: allSummary.jobs.map((j) => ({
            label: j.name,
            value: `₪${money(j.stats.pensionEmployer + j.stats.severanceEmployer + (j.stats.extraEmployerTotal || 0))}`,
            kind: "accent",
          })),
          total: { label: t("סה״כ הפרשות סוציאליות"), value: `₪${money(total.pensionEmployer + total.severanceEmployer + total.extraEmployer)}` },
        },
      },
    };
  }

  if (!monthlyShifts.length) {
    return {
      ...base,
      mode: "empty",
      empty: { title: t("אין נתונים למחזור זה"), sub: t("הוסף משמרות כדי לראות סטטיסטיקות") },
      cards: { allJobs: allJobsCard(fullConfig, shiftsByJob, displayDate) },
    };
  }

  const stats = calculateNetSalary(monthlyShifts, config, monthKeyOf(displayDate));
  const prevDate = new Date(displayDate);
  prevDate.setMonth(prevDate.getMonth() - 1);
  const prevShifts = getFilteredShiftsForMonth(shifts, config, prevDate.getMonth(), prevDate.getFullYear(), calculateEarned);
  const prevStats = prevShifts.length ? calculateNetSalary(prevShifts, config, monthKeyOf(prevDate)) : null;
  const predicted = predictEOM(stats, displayDate, monthlyShifts, config, now);
  const goal = Number(config.monthlyGoal || 0);
  const remaining = Math.max(goal - stats.net, 0);
  const global = isGlobalWorker(config);

  // Hours per remaining work day to reach the minimum (current salary month only).
  const nowMonth = getSalaryMonthOf(config, now);
  const hoursTarget = nowMonth.month === month && nowMonth.year === year ? computeDailyTarget(config, shifts, now) : null;

  let hours = null;
  if (global) {
    const bars = [goalBar(stats.contractHours, getStandardMonthlyHours(config), t("שעות (כולל חופשה ומחלה) מתוך שעות התקן"), "", C)];
    const rows = [];
    const min = stats.monthlyMinimum;
    if (min) {
      bars.push(goalBar(min.hours, min.minimum, t("שעות מתוך המינימום החודשי בחוזה"), "", C));
      rows.push({
        text: min.met ? t("עמדת במינימום החודשי") : t("חסרות למינימום"),
        value: min.met ? t("+{0} שע׳", formatHours(min.diff)) : t("{0} שע׳", formatHours(min.missing)),
        color: min.met ? C.green : C.red,
      });
      if (hoursTarget?.monthly && hoursTarget.hours > 0) {
        rows.push({
          text: t("נדרש ליום עבודה · {0} ימי עבודה נותרו", hoursTarget.monthly.daysLeft),
          value: `${formatHoursMinutes(hoursTarget.hours)}${t(" שע׳")}`,
        });
      }
    }
    if (isNightHoursCounted(config)) {
      rows.push({
        text: `${t("שעות לילה (22:00–06:00)")}${stats.nightShiftCount > 0 ? t(" · {0} משמרות לילה", stats.nightShiftCount) : ""}`,
        value: `${formatHours(stats.nightHours)}${t(" שע׳")}`,
      });
    }
    hours = { title: t("שעות החודש"), bars, rows };
  }

  const payslipRows = [
    { label: t("שכר ברוטו"), value: `₪${money(stats.gross)}` },
    { label: t("דמי נסיעות (חודשי)"), value: `+ ₪${money(stats.travel)}`, kind: "positive" },
    ...(stats.monthBonuses || []).map((b) => ({ label: `${b.name}${b.everyMonth ? t(" (חודשי)") : ""}`, value: `+ ₪${money(b.amount)}`, kind: "positive" })),
    ...(stats.sicknessPay > 0 ? [{ label: t("דמי מחלה ששולמו"), value: `+ ₪${money(stats.sicknessPay)}`, kind: "positive" }] : []),
    { divider: true },
    { label: t("מס הכנסה"), value: `- ₪${money(stats.tax)}`, kind: "negative" },
    { label: t("ביטוח לאומי"), value: `- ₪${money(stats.nationalInsurance)}`, kind: "negative" },
    { label: t("מס בריאות"), value: `- ₪${money(stats.healthTax)}`, kind: "negative" },
    { label: t("פנסיה (חלק העובד)"), value: `- ₪${money(stats.pensionEmployee)}`, kind: "negative" },
    ...(stats.extraFunds || []).filter((f) => f.employee > 0).map((f) => ({ label: t("{0} (חלק העובד)", f.name), value: `- ₪${money(f.employee)}`, kind: "negative" })),
  ];

  return {
    ...base,
    mode: "month",
    title: t("סיכום שכר חודשי"),
    cards: {
      net: {
        label: t("נטו משוער לבנק"),
        value: `₪${money(stats.net)}`,
        sub: t("משמרות מ-{0}", formatSalaryCycleRange(config, month, year)),
        quick: quick(stats.totalHours, stats.shiftCount),
      },
      hours,
      allJobs: allJobsCard(fullConfig, shiftsByJob, displayDate),
      predictor:
        isCurrentMonth && stats.shiftCount > 3 && predicted && isFinite(predicted) && predicted > stats.net
          ? {
              label: t("תחזית לסוף חודש (נטו)"),
              value: `₪${predicted.toLocaleString()}`,
              badge: `${t("פלוס ₪")}${(predicted - stats.net).toLocaleString()}${t(" מהמצב הנוכחי")}`,
            }
          : null,
      comparison: comparisonCard(stats, prevStats, C),
      goal: {
        title: t("יעד חודשי"),
        bar: goalBar(stats.net, config.monthlyGoal, t("התקדמות ליעד"), "₪", C),
        rows: [{ text: t("נותרו"), value: `₪${money(remaining)}` }],
        meta: [`${t("ימים נותרו: ")}${daysLeft}`, `${t("נדרש ליום: ₪")}${money(daysLeft > 0 ? Math.ceil(remaining / daysLeft) : 0)}`],
      },
      charts: chartsCard(t("גרפים חודשיים"), monthlyShifts, config, global, C),
      payslip: { title: t("פירוט תלוש (משוער)"), rows: payslipRows, tax: taxBracketCard(stats) },
      employer: {
        title: t("הפרשות מעסיק"),
        rows: [
          { label: t("תגמולי מעסיק (6.5%)"), value: `₪${money(stats.pensionEmployer)}`, kind: "accent" },
          { label: t("פיצויים (6%)"), value: `₪${money(stats.severanceEmployer)}`, kind: "accent" },
          ...(stats.extraFunds || []).filter((f) => f.employer > 0).map((f) => ({ label: t("{0} (חלק המעסיק)", f.name), value: `₪${money(f.employer)}`, kind: "accent" })),
        ],
        total: { label: t("סה״כ הפרשות סוציאליות"), value: `₪${money(stats.pensionEmployer + stats.severanceEmployer + (stats.extraEmployerTotal || 0))}` },
      },
    },
  };
}
