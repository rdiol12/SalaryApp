import React from "react";
import {
  View,
  StyleSheet,
  ScrollView,
  Dimensions,
  TouchableOpacity,
  Platform,
} from "react-native";
import Text from "../../../shared/i18n/Text";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Ionicons from "../../../shared/i18n/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import { BlurView } from "expo-blur";
import Animated, { FadeInUp, ZoomIn } from "react-native-reanimated";
import {
  calculateNetSalary,
  predictEOM,
  safeLocale,
} from "../utils/calculations.js";
import GoalProgressBar from "./GoalProgressBar.js";
import { darkTheme as T, themedStyles } from "../../../shared/theme.js";
import StatCharts from "./stats/StatCharts.js";
import { getFilteredShiftsForMonth } from "../utils/shiftFilters.js";
import { getSalaryCycleRange, getSalaryMonthOf, formatSalaryCycleRange } from "../utils/salaryCycle.js";
import { computeDailyTarget, formatHoursMinutes } from "../utils/dailyTarget.js";

// New Insight Components
import SalaryPredictor from "./insights/SalaryPredictor.js";
import TaxBracketVisualizer from "./insights/TaxBracketVisualizer.js";
import ComparisonInsight from "./insights/ComparisonInsight.js";
import AllJobsSummary from "./insights/AllJobsSummary.js";
import { calculateAllJobsSummary, getJobs } from "../utils/jobs.js";
import { monthKeyOf } from "../utils/bonuses.js";
import {
  isGlobalWorker,
  getStandardMonthlyHours,
} from "../utils/employment.js";
import { isNightHoursCounted, formatHours } from "../utils/workHours.js";
import { orderSections } from "../../../bayit/engine/sections.js";
import { t } from "../../../shared/i18n";

/**
 * The monthly screen's cards, in their default order. The "all jobs" view
 * draws the ones it has (net, allJobs, comparison, goal, charts, employer)
 * in the same order.
 */
export const MONTHLY_SECTIONS = [
  { id: "net", label: "נטו משוער לבנק" },
  { id: "hours", label: "שעות החודש (עובד גלובלי)" },
  { id: "allJobs", label: "כל העבודות" },
  { id: "predictor", label: "תחזית לסוף החודש" },
  { id: "comparison", label: "השוואה לחודש הקודם" },
  { id: "goal", label: "יעד חודשי" },
  { id: "charts", label: "גרפים חודשיים" },
  { id: "payslip", label: "פירוט תלוש" },
  { id: "employer", label: "הפרשות מעסיק" },
];
const SECTION_IDS = MONTHLY_SECTIONS.map((s) => s.id);

export default function AdvancedStats({
  monthlyShifts,
  shifts,
  config,
  fullConfig,
  shiftsByJob,
  displayDate,
  calculateEarned,
  onOpenPayslip,
  allJobs = false,
  sections,
}) {
  const insets = useSafeAreaInsets();
  const allSummary = React.useMemo(
    () =>
      allJobs && displayDate && getJobs(fullConfig).length > 1
        ? calculateAllJobsSummary(fullConfig, shiftsByJob, displayDate)
        : null,
    [allJobs, fullConfig, shiftsByJob, displayDate],
  );
  // The previous month of every job together, for the comparison card.
  const prevAllSummary = React.useMemo(() => {
    if (!allSummary) return null;
    const d = new Date(displayDate);
    d.setDate(1);
    d.setMonth(d.getMonth() - 1);
    const prev = calculateAllJobsSummary(fullConfig, shiftsByJob, d);
    return prev.total.shiftCount > 0 ? prev.total : null;
  }, [allSummary, fullConfig, shiftsByJob, displayDate]);
  // Every job's shifts of the month, each with its own job's settings.
  const allJobsShifts = React.useMemo(
    () =>
      allSummary
        ? allSummary.jobs.flatMap((j) =>
            j.shifts.map((shift) => ({ ...shift, _config: j.config })),
          )
        : [],
    [allSummary],
  );
  const stats = React.useMemo(
    () => calculateNetSalary(monthlyShifts, config, monthKeyOf(displayDate)),
    [monthlyShifts, config, displayDate],
  );

  // Hours per remaining work day to reach the minimum (current salary month only).
  const hoursTarget = React.useMemo(() => {
    if (!displayDate) return null;
    const now = getSalaryMonthOf(config, new Date());
    const shown = new Date(displayDate);
    if (now.month !== shown.getMonth() || now.year !== shown.getFullYear()) return null;
    return computeDailyTarget(config, shifts);
  }, [config, shifts, displayDate]);

  const prevMonthStats = React.useMemo(() => {
    if (!shifts || !displayDate) return null;
    const d = new Date(displayDate);
    d.setMonth(d.getMonth() - 1);
    const prevShifts = getFilteredShiftsForMonth(
      shifts,
      config,
      d.getMonth(),
      d.getFullYear(),
      calculateEarned,
    );
    return prevShifts.length > 0
      ? calculateNetSalary(prevShifts, config, monthKeyOf(d))
      : null;
  }, [shifts, displayDate, config, calculateEarned]);

  const predictedNet = React.useMemo(() => {
    return predictEOM(stats, displayDate || new Date(), monthlyShifts, config);
  }, [stats, displayDate, monthlyShifts, config]);

  const goal = Number(config.monthlyGoal || 0);
  const remaining = Math.max(goal - stats.net, 0);

  const month = displayDate ? displayDate.getMonth() : new Date().getMonth();
  const year = displayDate
    ? displayDate.getFullYear()
    : new Date().getFullYear();

  // Days left in this salary month, using its real length (28–31 days when
  // the cycle ends at the end of the month).
  const cycle = getSalaryCycleRange(config, month, year);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysLeft =
    today > cycle.end
      ? 0
      : today < cycle.start
        ? cycle.days
        : Math.round((cycle.end - today) / 86400000) + 1;
  // Today falls in the salary month being viewed (the forecast is shown only then).
  const isCurrentMonth = today >= cycle.start && today <= cycle.end;

  const dailyTarget = daysLeft > 0 ? Math.ceil(remaining / daysLeft) : 0;
  const chartWidth = Math.max(Dimensions.get("window").width - 100, 250);

  const safeLocale = (n) =>
    n && isFinite(n) ? Math.round(n).toLocaleString() : "0";

  // Room for the bottom tab bar, so the last card isn't hidden behind it.
  const bottomPad = (Platform.OS === "ios" ? insets.bottom || 20 : 20) + 68;

  // "כל העבודות" chip: one card with what reaches the bank from every job.
  if (allSummary) {
    const { total } = allSummary;
    // The monthly goal is one setting for the whole app: here it is
    // measured against what every job pays together.
    const allGoal = Number(fullConfig?.monthlyGoal ?? config.monthlyGoal) || 0;
    const allRemaining = Math.max(allGoal - total.net, 0);
  // Each card is a section the UI engine can reorder or hide
  // (sections prop: { order, hidden }).
  const allJobsViews = {
    net: (
        <Animated.View
          entering={FadeInUp.delay(100).duration(600)}
          style={[styles.premiumHeader]}
        >
          <BlurView intensity={T.glassIntensity} tint={T.isDark ? "dark" : "light"} style={styles.glassHeader}>
            <LinearGradient
              colors={["rgba(62, 142, 208, 0.9)", "rgba(37, 117, 176, 0.9)"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.netCard}
            >
              <Text style={styles.netLabelPremium}>{t("נטו משוער לבנק · כל העבודות")}</Text>
              <Text style={styles.netValuePremium}>₪{safeLocale(total.net)}</Text>
              <Text style={styles.cyclePremium}>
                {allSummary.jobs.map((j) => `${j.name} ₪${safeLocale(j.stats.net)}`).join(" · ")}
              </Text>
              <View style={styles.quickStatsPremium}>
                <View style={styles.quickItem}>
                  <Text style={styles.quickValPremium}>{Math.round(total.totalHours * 100) / 100}</Text>
                  <Text style={styles.quickLabPremium}>{t("שעות")}</Text>
                </View>
                <View style={styles.quickDividerPremium} />
                <View style={styles.quickItem}>
                  <Text style={styles.quickValPremium}>{total.shiftCount}</Text>
                  <Text style={styles.quickLabPremium}>{t("משמרות")}</Text>
                </View>
              </View>
            </LinearGradient>
          </BlurView>
        </Animated.View>
    ),
    allJobs: (
        <AllJobsSummary
          fullConfig={fullConfig}
          shiftsByJob={shiftsByJob}
          displayDate={displayDate}
        />
    ),
    comparison: (
      <>
        {prevAllSummary && (
          <Animated.View
            entering={FadeInUp.delay(200).duration(600)}
            style={styles.section}
          >
            <ComparisonInsight current={total} previous={prevAllSummary} />
          </Animated.View>
        )}
      </>
    ),
    goal: (
        <Animated.View
          entering={FadeInUp.delay(300).duration(600)}
          style={[styles.section, T.shadows.sm]}
        >
          <View style={styles.sectionHeader}>
            <Ionicons name="flag-outline" size={16} color={T.textSecondary} />
            <Text style={styles.sectionTitle}>{t("יעד חודשי · כל העבודות")}</Text>
          </View>
          <GoalProgressBar current={total.net} goal={allGoal} />
          <View style={styles.goalRow}>
            <Text style={styles.goalText}>{t("נותרו")}</Text>
            <Text style={styles.goalValue}>₪{safeLocale(allRemaining)}</Text>
          </View>
          <View style={styles.goalRowSecondary}>
            <Text style={styles.goalMeta}>{t("ימים נותרו: ")}{daysLeft}</Text>
            <Text style={styles.goalMeta}>
              {t("נדרש ליום: ₪")}{safeLocale(daysLeft > 0 ? Math.ceil(allRemaining / daysLeft) : 0)}
            </Text>
          </View>
        </Animated.View>
    ),
    charts: (
      <>
        {allJobsShifts.length > 0 && (
          <View style={[styles.section, { overflow: "hidden" }]}>
            <View style={styles.sectionHeader}>
              <Ionicons name="pulse-outline" size={16} color={T.textSecondary} />
              <Text style={styles.sectionTitle}>{t("גרפים חודשיים · כל העבודות")}</Text>
            </View>
            <StatCharts
              monthlyShifts={allJobsShifts}
              config={config}
              chartWidth={chartWidth}
              hoursOnly={allSummary.jobs.some((j) => isGlobalWorker(j.config))}
            />
          </View>
        )}
      </>
    ),
    employer: (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Ionicons name="shield-checkmark-outline" size={16} color={T.accent} />
            <Text style={[styles.sectionTitle, { color: T.accent }]}>
              {t("הפרשות מעסיק · כל העבודות")}
            </Text>
          </View>
          {allSummary.jobs.map((j) => (
            <DetailRow
              key={j.id}
              label={j.name}
              value={`₪${safeLocale(
                j.stats.pensionEmployer +
                  j.stats.severanceEmployer +
                  (j.stats.extraEmployerTotal || 0),
              )}`}
              color={T.accent}
            />
          ))}
          <View style={[styles.divider, { backgroundColor: T.accentLight }]} />
          <DetailRow
            label={t("סה״כ הפרשות סוציאליות")}
            value={`₪${safeLocale(total.pensionEmployer + total.severanceEmployer + total.extraEmployer)}`}
            color={T.accent}
            isBold
          />
        </View>
    ),
  };

    return (
      <ScrollView style={styles.container} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: bottomPad }}>
        <Text style={styles.headerTitle}>{t("סיכום כל העבודות")}</Text>
        {orderSections(SECTION_IDS, sections).map((id) => (
          <React.Fragment key={id}>{allJobsViews[id]}</React.Fragment>
        ))}
      </ScrollView>
    );
  }

  if (monthlyShifts.length === 0) {
    // Scrolls like the full screen: the all-jobs summary below is taller than
    // the screen, and a centred, non-scrolling view drew it over the header.
    return (
      <ScrollView
        style={styles.container}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.emptyContainer, { paddingBottom: bottomPad }]}
      >
        <Ionicons
          name="analytics-outline"
          size={48}
          color={T.textPlaceholder}
        />
        <Text style={styles.emptyTitle}>{t("אין נתונים למחזור זה")}</Text>
        <Text style={styles.emptySubtext}>
          {t("הוסף משמרות כדי לראות סטטיסטיקות")}
        </Text>
        <View style={{ alignSelf: "stretch", marginTop: 16 }}>
          <AllJobsSummary
            fullConfig={fullConfig}
            shiftsByJob={shiftsByJob}
            displayDate={displayDate}
          />
        </View>
      </ScrollView>
    );
  }

  // Each card is a section the UI engine can reorder or hide
  // (sections prop: { order, hidden }).
  const sectionViews = {
    net: (
      <Animated.View
        entering={FadeInUp.delay(100).duration(600)}
        style={[styles.premiumHeader]}
      >
        <BlurView
          intensity={T.glassIntensity}
          tint={T.isDark ? "dark" : "light"}
          style={styles.glassHeader}
        >
          <LinearGradient
            colors={["rgba(62, 142, 208, 0.9)", "rgba(37, 117, 176, 0.9)"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.netCard}
          >
            <Text style={styles.netLabelPremium}>{t("נטו משוער לבנק")}</Text>
            <Text style={styles.netValuePremium}>₪{safeLocale(stats.net)}</Text>
            {displayDate && (
              // The salary month can start in the previous month (e.g. 25–24):
              // show which days are counted.
              <Text style={styles.cyclePremium}>
                {t("משמרות מ-{0}", formatSalaryCycleRange(config, new Date(displayDate).getMonth(), new Date(displayDate).getFullYear()))}
              </Text>
            )}

            <View style={styles.quickStatsPremium}>
              <View style={styles.quickItem}>
                <Text style={styles.quickValPremium}>{stats.totalHours}</Text>
                <Text style={styles.quickLabPremium}>{t("שעות")}</Text>
              </View>
              <View style={styles.quickDividerPremium} />
              <View style={styles.quickItem}>
                <Text style={styles.quickValPremium}>{stats.shiftCount}</Text>
                <Text style={styles.quickLabPremium}>{t("משמרות")}</Text>
              </View>
            </View>
          </LinearGradient>
        </BlurView>
      </Animated.View>
    ),
    hours: (
      <>
      {isGlobalWorker(config) && (
        <View style={[styles.section, T.shadows.sm]}>
          <View style={styles.sectionHeader}>
            <Ionicons name="time-outline" size={16} color={T.textSecondary} />
            <Text style={styles.sectionTitle}>{t("שעות החודש")}</Text>
          </View>
          <GoalProgressBar
            current={stats.contractHours}
            goal={getStandardMonthlyHours(config)}
            label={t("שעות (כולל חופשה ומחלה) מתוך שעות התקן")}
            unit=""
          />
          {stats.monthlyMinimum && (
            <>
              <GoalProgressBar
                current={stats.monthlyMinimum.hours}
                goal={stats.monthlyMinimum.minimum}
                label={t("שעות מתוך המינימום החודשי בחוזה")}
                unit=""
              />
              <View style={styles.goalRow}>
                <Text style={styles.goalText}>
                  {stats.monthlyMinimum.met ? t("עמדת במינימום החודשי") : t("חסרות למינימום")}
                </Text>
                <Text
                  style={[
                    styles.goalValue,
                    { color: stats.monthlyMinimum.met ? T.green : T.red },
                  ]}
                >
                  {stats.monthlyMinimum.met
                    ? t("+{0} שע׳", formatHours(stats.monthlyMinimum.diff))
                    : t("{0} שע׳", formatHours(stats.monthlyMinimum.missing))}
                </Text>
              </View>
              {hoursTarget?.monthly && hoursTarget.hours > 0 && (
                <View style={styles.goalRow}>
                  <Text style={styles.goalText}>
                    {t("נדרש ליום עבודה · {0} ימי עבודה נותרו", hoursTarget.monthly.daysLeft)}
                  </Text>
                  <Text style={styles.goalValue}>
                    {formatHoursMinutes(hoursTarget.hours)}{t(" שע׳")}
                  </Text>
                </View>
              )}
            </>
          )}
          {isNightHoursCounted(config) && (
            <View style={styles.goalRow}>
              <Text style={styles.goalText}>
                {t("שעות לילה (22:00–06:00)")}
                {stats.nightShiftCount > 0 ? t(" · {0} משמרות לילה", stats.nightShiftCount) : ""}
              </Text>
              <Text style={styles.goalValue}>{formatHours(stats.nightHours)}{t(" שע׳")}</Text>
            </View>
          )}
        </View>
      )}
      </>
    ),
    allJobs: (
      <AllJobsSummary
        fullConfig={fullConfig}
        shiftsByJob={shiftsByJob}
        displayDate={displayDate}
      />
    ),
    predictor: (
      <>
      {isCurrentMonth && stats.shiftCount > 3 && (
        <Animated.View entering={FadeInUp.delay(200).duration(600)}>
          <SalaryPredictor predictedNet={predictedNet} currentNet={stats.net} />
        </Animated.View>
      )}
      </>
    ),
    comparison: (
      <>
      {prevMonthStats && (
        <Animated.View
          entering={FadeInUp.delay(300).duration(600)}
          style={styles.section}
        >
          <ComparisonInsight current={stats} previous={prevMonthStats} />
        </Animated.View>
      )}
      </>
    ),
    goal: (
      <Animated.View
        entering={FadeInUp.delay(400).duration(600)}
        style={[styles.section, T.shadows.sm]}
      >
        <View style={styles.sectionHeader}>
          <Ionicons name="flag-outline" size={16} color={T.textSecondary} />
          <Text style={styles.sectionTitle}>{t("יעד חודשי")}</Text>
        </View>
        <GoalProgressBar current={stats.net} goal={config.monthlyGoal} />
        <View style={styles.goalRow}>
          <Text style={styles.goalText}>{t("נותרו")}</Text>
          <Text style={styles.goalValue}>₪{safeLocale(remaining)}</Text>
        </View>
        <View style={styles.goalRowSecondary}>
          <Text style={styles.goalMeta}>{t("ימים נותרו: ")}{daysLeft}</Text>
          <Text style={styles.goalMeta}>
            {t("נדרש ליום: ₪")}{safeLocale(dailyTarget)}
          </Text>
        </View>
      </Animated.View>
    ),
    charts: (
      <View style={[styles.section, { overflow: 'hidden' }]}>
        <View style={styles.sectionHeader}>
          <Ionicons name="pulse-outline" size={16} color={T.textSecondary} />
          <Text style={styles.sectionTitle}>{t("גרפים חודשיים")}</Text>
        </View>
        <StatCharts
          monthlyShifts={monthlyShifts}
          config={config}
          chartWidth={chartWidth}
        />
      </View>
    ),
    payslip: (
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Ionicons
            name="document-text-outline"
            size={16}
            color={T.textSecondary}
          />
          <Text style={styles.sectionTitle}>{t("פירוט תלוש (משוער)")}</Text>
        </View>

        <DetailRow label={t("שכר ברוטו")} value={`₪${safeLocale(stats.gross)}`} />
        <DetailRow
          label={t("דמי נסיעות (חודשי)")}
          value={`+ ₪${safeLocale(stats.travel)}`}
          isPositive
        />
        {(stats.monthBonuses || []).map((b) => (
          <DetailRow
            key={b.id}
            label={`${b.name}${b.everyMonth ? t(" (חודשי)") : ""}`}
            value={`+ ₪${safeLocale(b.amount)}`}
            isPositive
          />
        ))}
        {stats.sicknessPay > 0 && (
          <DetailRow
            label={t("דמי מחלה ששולמו")}
            value={`+ ₪${safeLocale(stats.sicknessPay)}`}
            isPositive
          />
        )}
        <View style={styles.divider} />
        <DetailRow
          label={t("מס הכנסה")}
          value={`- ₪${safeLocale(stats.tax)}`}
          isNegative
        />
        <DetailRow
          label={t("ביטוח לאומי")}
          value={`- ₪${safeLocale(stats.nationalInsurance)}`}
          isNegative
        />
        <DetailRow
          label={t("מס בריאות")}
          value={`- ₪${safeLocale(stats.healthTax)}`}
          isNegative
        />
        <DetailRow
          label={t("פנסיה (חלק העובד)")}
          value={`- ₪${safeLocale(stats.pensionEmployee)}`}
          isNegative
        />
        {(stats.extraFunds || [])
          .filter((f) => f.employee > 0)
          .map((f) => (
            <DetailRow
              key={f.id}
              label={t("{0} (חלק העובד)", f.name)}
              value={`- ₪${safeLocale(f.employee)}`}
              isNegative
            />
          ))}

        <TaxBracketVisualizer taxInfo={stats.taxInfo} stats={stats} />

        <TouchableOpacity
          style={styles.fullPayslipBtn}
          onPress={onOpenPayslip}
          activeOpacity={0.7}
        >
          <Ionicons name="receipt-outline" size={16} color={T.accent} />
          <Text style={styles.fullPayslipText}>{t("צפה בסימולציית תלוש מלאה")}</Text>
        </TouchableOpacity>
      </View>
    ),
    employer: (
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Ionicons
            name="shield-checkmark-outline"
            size={16}
            color={T.accent}
          />
          <Text style={[styles.sectionTitle, { color: T.accent }]}>
            {t("הפרשות מעסיק")}
          </Text>
        </View>
        <DetailRow
          label={t("תגמולי מעסיק (6.5%)")}
          value={`₪${safeLocale(stats.pensionEmployer)}`}
          color={T.accent}
        />
        <DetailRow
          label={t("פיצויים (6%)")}
          value={`₪${safeLocale(stats.severanceEmployer)}`}
          color={T.accent}
        />
        {(stats.extraFunds || [])
          .filter((f) => f.employer > 0)
          .map((f) => (
            <DetailRow
              key={f.id}
              label={t("{0} (חלק המעסיק)", f.name)}
              value={`₪${safeLocale(f.employer)}`}
              color={T.accent}
            />
          ))}
        <View style={[styles.divider, { backgroundColor: T.accentLight }]} />
        <DetailRow
          label={t("סה״כ הפרשות סוציאליות")}
          value={`₪${safeLocale(stats.pensionEmployer + stats.severanceEmployer + (stats.extraEmployerTotal || 0))}`}
          color={T.accent}
          isBold
        />
      </View>
    ),
  };

  return (
    <ScrollView style={styles.container} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: bottomPad }}>
      <Text style={styles.headerTitle}>{t("סיכום שכר חודשי")}</Text>

      {orderSections(SECTION_IDS, sections).map((id) => (
        <React.Fragment key={id}>{sectionViews[id]}</React.Fragment>
      ))}

      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

const DetailRow = ({ label, value, isNegative, isPositive, isBold, color }) => (
  <View style={styles.detailRow}>
    <Text
      style={[
        styles.detailValue,
        isNegative && { color: T.red },
        isPositive && { color: T.green },
        color && { color },
        isBold && { fontWeight: "700", fontSize: 16 },
      ]}
    >
      {value}
    </Text>
    <Text
      style={[
        styles.detailLabel,
        isBold && { fontWeight: "700", color: T.text },
      ]}
    >
      {label}
    </Text>
  </View>
);

const styles = themedStyles(() => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: T.bg,
    padding: 16,
  },
  headerTitle: {
    color: T.text,
    fontSize: 20,
    fontWeight: "700",
    textAlign: "right",
    marginBottom: 16,
  },
  premiumHeader: {
    marginHorizontal: 0,
    marginTop: 8,
    // Space between the blue net-to-bank card and the card below it.
    marginBottom: 16,
    borderRadius: T.radiusLg,
    overflow: "hidden",
    ...T.shadows.lg,
  },
  glassHeader: {
    backgroundColor: "rgba(255,255,255,0.3)",
  },
  netCard: {
    padding: 24,
    alignItems: "center",
  },
  netLabelPremium: {
    color: "rgba(255,255,255,0.8)",
    fontSize: 14,
    fontWeight: "600",
    marginBottom: 4,
  },
  cyclePremium: {
    color: "rgba(255,255,255,0.8)",
    fontSize: 12,
    marginTop: 4,
  },
  netValuePremium: {
    color: "#fff",
    fontSize: 40,
    fontWeight: "800",
    letterSpacing: -1,
  },
  quickStatsPremium: {
    flexDirection: "row",
    marginTop: 20,
    width: "100%",
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.2)",
    paddingTop: 16,
    alignItems: "center",
  },
  quickItem: { flex: 1, alignItems: "center" },
  quickValPremium: {
    color: "#fff",
    fontSize: 20,
    fontWeight: "700",
  },
  quickLabPremium: {
    color: "rgba(255,255,255,0.7)",
    fontSize: 11,
    marginTop: 2,
    fontWeight: "600",
  },
  quickDividerPremium: {
    width: 1,
    height: 30,
    backgroundColor: "rgba(255,255,255,0.2)",
  },
  section: {
    backgroundColor: T.cardBg,
    borderRadius: T.radiusLg,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: T.border,
  },
  sectionHeader: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 6,
    marginBottom: 12,
  },
  sectionTitle: {
    color: T.textSecondary,
    fontSize: 12,
    fontWeight: "600",
  },
  detailRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 8,
  },
  goalRow: {
    flexDirection: "row-reverse",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 6,
  },
  goalRowSecondary: {
    flexDirection: "row-reverse",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 6,
  },
  goalText: {
    color: T.textSecondary,
    fontSize: 12,
  },
  goalValue: {
    color: T.accent,
    fontSize: 14,
    fontWeight: "700",
  },
  goalMeta: {
    color: T.textMuted,
    fontSize: 11,
  },
  detailLabel: {
    color: T.textSecondary,
    fontSize: 14,
  },
  detailValue: {
    color: T.text,
    fontSize: 14,
    fontWeight: "600",
  },
  divider: {
    height: 1,
    backgroundColor: T.divider,
    marginVertical: 4,
  },
  fullPayslipBtn: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 12,
    paddingVertical: 10,
    borderRadius: T.radiusMd,
    borderWidth: 1,
    borderColor: T.accent,
    backgroundColor: T.accentLight,
    gap: 8,
  },
  fullPayslipText: {
    color: T.accent,
    fontSize: 13,
    fontWeight: "700",
  },
  // flexGrow (not flex) lets the content grow past the screen and scroll,
  // while a short empty state still sits in the middle.
  emptyContainer: {
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
  },
  emptyTitle: {
    color: T.textSecondary,
    fontSize: 16,
    fontWeight: "600",
  },
  emptySubtext: {
    color: T.textMuted,
    fontSize: 13,
  },
}));
