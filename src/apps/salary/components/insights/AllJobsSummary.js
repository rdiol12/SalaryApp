import React, { useMemo, useState } from "react";
import { View, StyleSheet, TouchableOpacity, LayoutAnimation } from "react-native";
import Text from "../../../../shared/i18n/Text";
import Ionicons from "../../../../shared/i18n/Ionicons";
import { darkTheme as T, themedStyles } from "../../../../shared/theme.js";
import { calculateAllJobsSummary, getJobs, getJobConfig } from "../../utils/jobs.js";
import { formatSalaryCycleRange } from "../../utils/salaryCycle.js";
import { describeTaxMode } from "../../utils/calculations.js";
import { t as tr } from "../../../../shared/i18n";

const fmt = (n) => (n && isFinite(n) ? Math.round(n).toLocaleString() : "0");

const TAX_LABEL = {
  regular: "מס רגיל + נקודות זיכוי",
  secondary: "עבודה נוספת: 47% ללא זיכוי",
  coordinated: "תיאום מס",
};

/**
 * Month summary of every job (pay, travel, bonuses, deductions, net) and the
 * total across jobs. Shown only when the worker has more than one job.
 */
export default function AllJobsSummary({ fullConfig, shiftsByJob, displayDate }) {
  const summary = useMemo(
    () =>
      getJobs(fullConfig).length > 1 && displayDate
        ? calculateAllJobsSummary(fullConfig, shiftsByJob, displayDate)
        : null,
    [fullConfig, shiftsByJob, displayDate],
  );
  if (!summary) return null;

  const { jobs, total } = summary;

  return (
    <View style={[styles.section, T.shadows.sm]}>
      <View style={styles.sectionHeader}>
        <Ionicons name="layers-outline" size={16} color={T.textSecondary} />
        <Text style={styles.sectionTitle}>{tr("כל העבודות")}</Text>
      </View>

      {jobs.map((j) => {
        const deductions =
          j.stats.tax + j.stats.social + j.stats.pensionEmployee + j.stats.extraEmployeeTotal;
        const taxLabel = describeTaxMode(j.stats) || TAX_LABEL.regular;
        return (
          <Collapsible
            key={j.id}
            style={styles.jobBlock}
            header={
              <>
                <View style={styles.jobHeader}>
                  <Text style={styles.jobName}>
                    {j.name}
                    {j.isPrimary ? tr(" · ראשית") : ""}
                  </Text>
                  <Text style={styles.jobNet}>₪{fmt(j.stats.net)}</Text>
                </View>
                <Text style={styles.jobMeta}>
                  {formatSalaryCycleRange(getJobConfig(fullConfig, j.id), displayDate.getMonth(), displayDate.getFullYear())}
                  {" · "}
                  {j.stats.shiftCount}{tr(" משמרות · ")}{j.stats.totalHours}{tr(" שעות · ברוטו ₪")}
                  {fmt(j.stats.gross + j.stats.monthlyBonus)}{tr(" · ניכויים ₪")}{fmt(deductions)}
                </Text>
              </>
            }
            alwaysShown={
              j.payBasis.amount <= 0 && (
                <Text style={styles.warning}>
                  {tr(
                    "לא הוגדר {0} לעבודה הזו, ולכן השעות לא מחושבות. היכנס להגדרות, בחר את \"{1}\" ב\"העבודות שלי\" ומלא את השכר.",
                    j.payBasis.type === "global" ? "שכר חודשי" : "שכר שעתי",
                    j.name,
                  )}
                </Text>
              )
            }
          >
            <Text style={styles.jobMeta}>{taxLabel}</Text>
            <Row
              label={j.payBasis.type === "global" ? tr("שכר גלובלי (הגדרה)") : tr("שכר שעתי (הגדרה)")}
              value={
                j.payBasis.type === "global"
                  ? tr("₪{0} לחודש", fmt(j.payBasis.amount))
                  : tr("₪{0} לשעה", j.payBasis.amount)
              }
            />
            <Row label={tr("ברוטו (כולל נסיעות)")} value={`₪${fmt(j.stats.gross + j.stats.monthlyBonus)}`} />
            <Row label={tr("מתוכם נסיעות")} value={`₪${fmt(j.stats.travel)}`} />
            <Row label={tr("מתוכם בונוסים")} value={`₪${fmt(j.bonuses)}`} />
            {(j.stats.monthBonuses || []).map((b) => (
              <Row key={b.id} label={`  • ${b.name}`} value={`₪${fmt(b.amount)}`} />
            ))}
            <Row label={tr("מס הכנסה")} value={`- ₪${fmt(j.stats.tax)}`} negative />
            <Row label={tr("ביטוח לאומי")} value={`- ₪${fmt(j.stats.nationalInsurance)}`} negative />
            <Row label={tr("מס בריאות")} value={`- ₪${fmt(j.stats.healthTax)}`} negative />
            {j.stats.pensionEmployee > 0 && (
              <Row label={tr("פנסיה (חלק העובד)")} value={`- ₪${fmt(j.stats.pensionEmployee)}`} negative />
            )}
            {(j.stats.extraFunds || [])
              .filter((f) => f.employee > 0)
              .map((f) => (
                <Row
                  key={f.id}
                  label={tr("{0} (חלק העובד)", f.name)}
                  value={`- ₪${fmt(f.employee)}`}
                  negative
                />
              ))}
            <Row label={tr("סה״כ ניכויים")} value={`- ₪${fmt(deductions)}`} negative bold />
          </Collapsible>
        );
      })}

      <Collapsible
        style={styles.totalBlock}
        header={
          <>
            <View style={styles.jobHeader}>
              <Text style={styles.totalLabel}>{tr("סה״כ נטו מכל העבודות")}</Text>
              <Text style={styles.totalNet}>₪{fmt(total.net)}</Text>
            </View>
            <Text style={styles.jobMeta}>
              {total.shiftCount}{tr(" משמרות · ")}{total.totalHours.toFixed(1)}{tr(" שעות")}
            </Text>
          </>
        }
      >
        <Row label={tr("ברוטו כולל")} value={`₪${fmt(total.gross + jobs.reduce((s, j) => s + j.stats.monthlyBonus, 0))}`} />
        <Row label={tr("נסיעות")} value={`₪${fmt(total.travel)}`} />
        <Row label={tr("בונוסים")} value={`₪${fmt(total.bonuses)}`} />
        <Row label={tr("מס הכנסה")} value={`- ₪${fmt(total.tax)}`} negative />
        <Row
          label={tr("ביטוח לאומי")}
          value={`- ₪${fmt(jobs.reduce((t, j) => t + j.stats.nationalInsurance, 0))}`}
          negative
        />
        <Row
          label={tr("מס בריאות")}
          value={`- ₪${fmt(jobs.reduce((t, j) => t + j.stats.healthTax, 0))}`}
          negative
        />
        <Row label={tr("פנסיה וקרנות")} value={`- ₪${fmt(total.pension)}`} negative />
        <Row label={tr("שעות / משמרות")} value={`${total.totalHours.toFixed(1)} / ${total.shiftCount}`} />
      </Collapsible>

      <Text style={styles.note}>
        {tr("כל מעסיק מנכה מס וביטוח לאומי לפי השכר אצלו. בסוף השנה ייתכן הפרש מול מס הכנסה וביטוח לאומי.")}
      </Text>
    </View>
  );
}

// Header always visible; tap it to show or hide the detailed rows.
const Collapsible = ({ header, alwaysShown, children, style }) => {
  const [open, setOpen] = useState(false);
  const toggle = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setOpen((o) => !o);
  };
  return (
    <View style={style}>
      <TouchableOpacity
        onPress={toggle}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
      >
        {header}
        <View style={styles.toggleRow}>
          <Text style={styles.toggleText}>{open ? tr("הסתר פירוט") : tr("הצג פירוט")}</Text>
          <Ionicons name={open ? "chevron-up" : "chevron-down"} size={14} color={T.accent} />
        </View>
      </TouchableOpacity>
      {alwaysShown || null}
      {open && <View style={styles.details}>{children}</View>}
    </View>
  );
};

const Row = ({ label, value, negative, bold }) => (
  <View style={styles.row}>
    <Text style={[styles.rowLabel, bold && styles.bold]}>{label}</Text>
    <Text style={[styles.rowValue, negative && { color: T.red }, bold && styles.bold]}>
      {value}
    </Text>
  </View>
);

const styles = themedStyles(() => StyleSheet.create({
  section: {
    backgroundColor: T.cardBg,
    borderRadius: T.radiusLg,
    padding: 16,
    marginHorizontal: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: T.border,
  },
  sectionHeader: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 6,
    marginBottom: 10,
  },
  sectionTitle: { color: T.text, fontSize: 14, fontWeight: "700" },
  jobBlock: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: T.divider,
  },
  jobHeader: {
    flexDirection: "row-reverse",
    justifyContent: "space-between",
    alignItems: "center",
  },
  jobName: { color: T.text, fontSize: 14, fontWeight: "800" },
  jobNet: { color: T.accent, fontSize: 16, fontWeight: "800" },
  jobMeta: {
    color: T.textMuted,
    fontSize: 11,
    textAlign: "right",
    marginTop: 2,
    marginBottom: 4,
  },
  row: {
    flexDirection: "row-reverse",
    justifyContent: "space-between",
    paddingVertical: 4,
  },
  toggleRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 4,
    marginTop: 2,
  },
  toggleText: { color: T.accent, fontSize: 12, fontWeight: "600" },
  details: { marginTop: 6 },
  rowLabel: { color: T.textSecondary, fontSize: 12 },
  rowValue: { color: T.text, fontSize: 12, fontWeight: "600" },
  bold: { fontWeight: "800" },
  warning: {
    color: T.red,
    backgroundColor: T.redLight,
    borderRadius: T.radiusSm,
    padding: 8,
    fontSize: 12,
    fontWeight: "600",
    textAlign: "right",
    marginVertical: 4,
  },
  totalBlock: { paddingTop: 12 },
  totalLabel: { color: T.text, fontSize: 14, fontWeight: "800" },
  totalNet: { color: T.green, fontSize: 20, fontWeight: "900" },
  note: {
    color: T.textMuted,
    fontSize: 10,
    textAlign: "right",
    marginTop: 10,
  },
}));
