import React, { useMemo } from "react";
import { View, StyleSheet } from "react-native";
import Text from "../../../../shared/i18n/Text";
import Ionicons from "../../../../shared/i18n/Ionicons";
import { darkTheme as T, themedStyles } from "../../../../shared/theme.js";
import { HEBREW_MONTHS } from "../../utils/shiftFilters.js";
import { estimateAnnualTaxRefund } from "../../utils/taxRefund.js";
import { t } from "../../../../shared/i18n";

const fmt = (n) => (n && isFinite(n) ? Math.round(Math.abs(n)).toLocaleString() : "0");

const TAX_LABEL = {
  regular: "מדרגות + נקודות זיכוי",
  secondary: "עבודה נוספת: 47%",
  coordinated: "תיאום מס",
};

/**
 * Estimated income tax refund (or amount owed) for a tax year: tax withheld
 * by every job versus the tax on the combined yearly income.
 */
export default function TaxRefundEstimate({ fullConfig, shiftsByJob, year }) {
  const r = useMemo(
    () => (fullConfig ? estimateAnnualTaxRefund(fullConfig, shiftsByJob, year) : null),
    [fullConfig, shiftsByJob, year],
  );
  if (!r || !r.hasData) return null;

  const isRefund = r.refund >= 0;
  const color = isRefund ? T.green : T.red;
  const period =
    r.months === 12
      ? t("ינואר–דצמבר {0}", year)
      : t("{0}–{1} {2} ({3} חודשים)", HEBREW_MONTHS[r.firstMonth], HEBREW_MONTHS[r.lastMonth], year, r.months);

  return (
    <View style={[styles.section, T.shadows.sm]}>
      <View style={styles.sectionHeader}>
        <Ionicons name="receipt-outline" size={16} color={T.textSecondary} />
        <Text style={styles.sectionTitle}>{t("הערכת החזר מס שנתי")}</Text>
      </View>

      <View style={[styles.hero, { backgroundColor: isRefund ? T.greenLight : T.redLight }]}>
        <Text style={styles.heroLabel}>{isRefund ? t("החזר מס משוער") : t("חוב מס משוער")}</Text>
        <Text style={[styles.heroValue, { color }]}>₪{fmt(r.refund)}</Text>
        <Text style={styles.heroSub}>{period}</Text>
      </View>

      {r.jobs
        .filter((j) => j.monthsWorked > 0)
        .map((j) => (
          <Row
            key={j.id}
            label={t("מס שנוכה: {0} ({1})", j.name, j.taxMode === "regular" ? TAX_LABEL.regular : TAX_LABEL[j.taxMode])}
            value={`₪${fmt(j.withheld)}`}
          />
        ))}
      <Row label={t("סה״כ מס שנוכה")} value={`₪${fmt(r.withheld)}`} bold />

      <View style={styles.divider} />
      <Row label={t("הכנסה חייבת מכל העבודות")} value={`₪${fmt(r.taxable)}`} />
      <Row label={t("מס לפי מדרגות על ההכנסה המשותפת")} value={`₪${fmt(r.taxBeforeCredits)}`} />
      <Row
        label={t("נקודות זיכוי ({0} × {1} חודשים)", r.creditPoints, r.months)}
        value={`- ₪${fmt(r.creditPointsValue)}`}
        negative
      />
      {r.pensionCredit > 0 && (
        <Row label={t("זיכוי על הפקדה לפנסיה (35%)")} value={`- ₪${fmt(r.pensionCredit)}`} negative />
      )}
      <Row label={t("מס שהיה צריך לשלם")} value={`₪${fmt(r.liability)}`} bold />

      <Text style={styles.note}>
        {t("זוהי הערכה בלבד, לפי המשמרות והשכר שהוזנו באפליקציה ומדרגות המס של 2026. המס בפועל נקבע לפי טופסי 106 מהמעסיקים, וההחזר מתקבל רק לאחר הגשת בקשה (טופס 135) למס הכנסה, עד 6 שנים אחורה. לא נכללים זיכויים ותרומות נוספים, וגם לא החזר ביטוח לאומי.")}
        {r.isPartialYear
          ? t(" החישוב כולל רק את החודשים שיש עליהם נתונים, ולכן ייתכן שינוי עד סוף השנה.")
          : ""}
        {!isRefund
          ? t(" נראה שנוכה פחות מס מהנדרש. כדאי לבדוק תיאום מס כדי לא לצבור חוב.")
          : ""}
      </Text>
    </View>
  );
}

const Row = ({ label, value, negative, bold }) => (
  <View style={styles.row}>
    <Text style={[styles.rowLabel, bold && styles.bold]}>{label}</Text>
    <Text style={[styles.rowValue, negative && { color: T.green }, bold && styles.bold]}>
      {value}
    </Text>
  </View>
);

const styles = themedStyles(() => StyleSheet.create({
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
    marginBottom: 10,
  },
  sectionTitle: { color: T.text, fontSize: 14, fontWeight: "700" },
  hero: {
    borderRadius: T.radiusMd,
    paddingVertical: 14,
    alignItems: "center",
    marginBottom: 10,
  },
  heroLabel: { color: T.textSecondary, fontSize: 12, fontWeight: "600" },
  heroValue: { fontSize: 28, fontWeight: "900", marginVertical: 2 },
  heroSub: { color: T.textMuted, fontSize: 11 },
  row: {
    flexDirection: "row-reverse",
    justifyContent: "space-between",
    paddingVertical: 3,
    gap: 8,
  },
  rowLabel: { color: T.textSecondary, fontSize: 12, flexShrink: 1, textAlign: "right" },
  rowValue: { color: T.text, fontSize: 12, fontWeight: "600" },
  bold: { fontWeight: "800", color: T.text },
  divider: { height: 1, backgroundColor: T.divider, marginVertical: 8 },
  note: {
    color: T.textMuted,
    fontSize: 10,
    textAlign: "right",
    marginTop: 10,
    lineHeight: 15,
  },
}));
