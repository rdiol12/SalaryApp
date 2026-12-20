import React, { useState } from "react";
import {
  Modal,
  View,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  Alert,
  Platform,
  TextInput,
  LayoutAnimation,
  UIManager,
} from "react-native";
import Text from "../../../shared/i18n/Text";
import { WebView } from "react-native-webview";
import SwipeSheet from "../../../shared/components/SwipeSheet.js";
import Ionicons from "../../../shared/i18n/Ionicons";
import { monthKeyOf, monthKeyLabel } from "../utils/bonuses.js";
import { exportMonthToExcel } from "../utils/exportUtils";
import { buildPocketFlowSalaryLink, parseAmount, sendSalaryToPocketFlow } from "../utils/pocketflow.js";

import { payslipFigures, payslipHtml, pct } from "../utils/payslip.js";
import { darkTheme as T, themedStyles } from "../../../shared/theme";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { formatSalaryCycleRange } from "../utils/salaryCycle.js";
import { t as tr } from "../../../shared/i18n";

if (Platform.OS === "android" && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const fmt = (n) => (n && isFinite(n) ? Math.round(n).toLocaleString() : "0");

export default function PayslipModal({
  visible,
  onClose,
  shifts,
  config,
  displayDate,
}) {
  const fig = payslipFigures({ shifts, config, displayDate });
  const { stats, taxNote, date, month, year, hourlyRate, travelDaily, monthlyBonus, monthBonuses, pensionPct, workGross, overtimeTierBreakdown, isGlobal, globalRows, travelDays, vacationDays, vacationPay, sickDays, extraFunds, totalDeductions, employerTotal, displayGross } = fig;
  const buildPayslipHtml = () => payslipHtml(fig, config);
  const [webViewVisible, setWebViewVisible] = useState(false);

  const monthKey = monthKeyOf(date);
  const jobName = config.hasMultipleJobs ? config.jobName : null;

  // Excel: the month's shifts plus the summary shown on this payslip.
  const handleExportExcel = async () => {
    try {
      await exportMonthToExcel({ shifts, stats, monthKey, title: monthKeyLabel(monthKey), jobName });
    } catch (e) {
      Alert.alert(tr("שגיאה"), tr("לא ניתן לייצא את הקובץ"));
    }
  };

  // PocketFlow (iOS): the amount starts at the calculated net and can be corrected to the real payslip.
  const [pocketAmount, setPocketAmount] = useState(null);
  const pocketValue = pocketAmount ?? (stats.net > 0 ? String(Math.round(stats.net)) : "");
  const pocketParsed = parseAmount(pocketValue);
  const pocketFinal = buildPocketFlowSalaryLink({ amount: pocketParsed || 0, monthKey }).final;
  const handleSendToPocketFlow = async () => {
    if (!pocketParsed) return;
    const opened = await sendSalaryToPocketFlow({ amount: pocketParsed, monthKey, hours: Number(stats.totalHours) || 0, jobName });
    if (!opened) Alert.alert("PocketFlow", tr("PocketFlow אינו מותקן במכשיר הזה."));
  };

  // Single tap → show HTML payslip in-app WebView
  const handleOpenPdf = () => {
    setWebViewVisible(true);
  };

  // Long press → generate PDF and share
  const handleSharePdf = async () => {
    try {
      const html = buildPayslipHtml();
      const { uri } = await Print.printToFileAsync({ html });
      await Sharing.shareAsync(uri, {
        mimeType: "application/pdf",
        dialogTitle: tr("שתף תלוש שכר"),
      });
    } catch (e) {
      Alert.alert(tr("שגיאה"), tr("לא ניתן לשתף את ה-PDF"));
    }
  };

  return (
    <SwipeSheet visible={visible} onClose={onClose} backgroundColor={T.bg}>
      {({ dragHandlers, SheetScrollView }) => (
      <>
      <View style={styles.animatedWrapper}>
      <SafeAreaView style={styles.wrapper}>
        <View {...dragHandlers}>
        {/* Drag handle */}
        <View style={styles.dragHandle}>
          <View style={styles.dragIndicator} />
        </View>

        {/* App header — close on LEFT, share on RIGHT (standard iOS) */}
        <View style={styles.appHeader}>
          <TouchableOpacity onPress={onClose} activeOpacity={0.7}>
            <Ionicons name="close" size={24} color="#fff" />
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>{tr("תלוש שכר")}</Text>
            <Ionicons name="document-text-outline" size={18} color="#fff" />
          </View>
          <TouchableOpacity onPress={handleSharePdf} activeOpacity={0.7}>
            <Ionicons name="share-outline" size={24} color="#fff" />
          </TouchableOpacity>
        </View>
        </View>

        <SheetScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
        >
          {/* === SUMMARY: the numbers that matter, tap to view the full payslip === */}
          <TouchableOpacity
            activeOpacity={0.95}
            onPress={handleOpenPdf}
            onLongPress={handleSharePdf}
            delayLongPress={600}
          >
            <View style={styles.heroCard}>
              <Text style={styles.heroMonth}>{tr("תלוש משכורת לחודש ")}{month}/{year}</Text>
              <Text style={styles.heroPeriod}>
                {formatSalaryCycleRange(config, date.getMonth(), date.getFullYear())}
              </Text>

              <Text style={styles.netLabel}>{tr("נטו לתשלום")}</Text>
              <Text style={styles.netValue}>₪{fmt(stats.net)}</Text>

              <View style={styles.heroSplit}>
                <View style={styles.heroSplitItem}>
                  <Text style={styles.heroSplitLabel}>{tr("ברוטו")}</Text>
                  <Text style={styles.heroSplitValue}>₪{fmt(displayGross)}</Text>
                </View>
                <View style={styles.heroSplitDivider} />
                <View style={styles.heroSplitItem}>
                  <Text style={styles.heroSplitLabel}>{tr("ניכויים")}</Text>
                  <Text style={[styles.heroSplitValue, { color: T.red }]}>
                    −₪{fmt(totalDeductions)}
                  </Text>
                </View>
              </View>

              <View style={styles.summaryRow}>
                <SummaryBadge icon="briefcase-outline" label={tr("משמרות")} value={stats.shiftCount} color={T.accent} />
                <SummaryBadge icon="time-outline" label={tr("שעות")} value={stats.totalHours} color={T.green} />
                {vacationDays > 0 && (
                  <SummaryBadge icon="sunny-outline" label={tr("חופשה")} value={vacationDays} color={T.orange} />
                )}
                {sickDays > 0 && (
                  <SummaryBadge icon="medical-outline" label={tr("מחלה")} value={sickDays} color={T.red} />
                )}
              </View>
            </View>
          </TouchableOpacity>

          {/* === BREAKDOWN: collapsed by default, total always visible === */}
          <Section icon="trending-up-outline" title={tr("הכנסות")} total={`₪${fmt(displayGross)}`}>
            <TableHeader />
            {isGlobal ? (
              globalRows.map((r, i) => (
                <TableRow
                  key={`g${i}`}
                  label={r.label}
                  qty={r.qty}
                  rate={r.rate}
                  amount={r.amount}
                />
              ))
            ) : overtimeTierBreakdown.length > 0 ? (
              overtimeTierBreakdown.map((tier, i) => (
                <TableRow
                  key={i}
                  label={
                    tier.multiplier === 1
                      ? tr("שכר יסוד")
                      : tr("שעות נוספות {0}%", Math.round(tier.multiplier * 100))
                  }
                  qty={tr("{0} שע׳", tier.hours.toFixed(2))}
                  rate={`₪${fmt(hourlyRate * tier.multiplier)}`}
                  amount={tier.amount}
                />
              ))
            ) : (
              <TableRow
                label={tr("שכר יסוד")}
                qty={tr("{0} שע׳", stats.totalHours)}
                rate={`₪${fmt(hourlyRate)}`}
                amount={workGross}
              />
            )}
            {stats.travel > 0 && (
              <TableRow
                label={tr("נסיעות")}
                qty={travelDays > 0 ? tr("{0} ימים", travelDays) : "—"}
                rate={travelDaily > 0 ? `₪${fmt(travelDaily)}` : "—"}
                amount={stats.travel}
              />
            )}
            {vacationDays > 0 && !isGlobal && (
              <TableRow
                label={tr("ימי חופשה")}
                qty={tr("{0} ימים", vacationDays)}
                rate={`₪${fmt(hourlyRate * 8)}`}
                amount={vacationPay}
              />
            )}
            {sickDays > 0 && !isGlobal && (
              <TableRow
                label={tr("ימי מחלה")}
                qty={tr("{0} ימים", sickDays)}
                rate={stats.sicknessPay > 0 ? `₪${fmt(Math.round(stats.sicknessPay / sickDays))}` : "—"}
                amount={stats.sicknessPay}
              />
            )}
            {monthBonuses.map((b) => (
              <TableRow
                key={b.id}
                label={b.name}
                qty="—"
                rate="—"
                amount={b.amount}
              />
            ))}
          </Section>

          <Section
            icon="remove-circle-outline"
            title={tr("ניכויים")}
            total={`−₪${fmt(totalDeductions)}`}
            totalColor={T.red}
          >
            <DeductionRow label={tr("מס הכנסה")} note={taxNote} amount={stats.tax} />
            <DeductionRow label={tr("ביטוח לאומי")} amount={stats.nationalInsurance} />
            <DeductionRow label={tr("מס בריאות")} amount={stats.healthTax} />
            <DeductionRow
              label={tr("פנסיה עובד ({0}%)", pensionPct)}
              amount={stats.pensionEmployee}
            />
            {extraFunds
              .filter((f) => f.employee > 0)
              .map((f) => (
                <DeductionRow
                  key={f.id}
                  label={tr("{0} עובד ({1}%)", f.name, pct(f.employeeRate))}
                  amount={f.employee}
                />
              ))}
          </Section>

          <Section
            icon="business-outline"
            title={tr("הפרשות מעסיק")}
            subtitle={tr("למידע, לא מנוכה מהנטו")}
            total={`₪${fmt(employerTotal)}`}
            totalColor={T.textSecondary}
          >
            <EmployerRow label={tr("תגמולי מעסיק (6.5%)")} amount={stats.pensionEmployer} />
            <EmployerRow label={tr("פיצויים (6%)")} amount={stats.severanceEmployer} />
            {extraFunds
              .filter((f) => f.employer > 0)
              .map((f) => (
                <EmployerRow
                  key={f.id}
                  label={tr("{0} מעסיק ({1}%)", f.name, pct(f.employerRate))}
                  amount={f.employer}
                />
              ))}
          </Section>

          <Section icon="person-outline" title={tr("פרטי העובד")}>
            <InfoRow label={tr("שם העובד")} value={config.userName || "—"} />
            <InfoRow
              label={tr("תקופת שכר")}
              value={formatSalaryCycleRange(config, date.getMonth(), date.getFullYear())}
            />
            {isGlobal ? (
              <InfoRow label={tr("שכר גלובלי")} value={`₪${fmt(stats.baseSalary)}`} />
            ) : (
              <InfoRow label={tr("שכר שעתי")} value={`₪${fmt(hourlyRate)}`} />
            )}
            {travelDaily > 0 && (
              <InfoRow label={tr("נסיעות יומי")} value={`₪${fmt(travelDaily)}`} />
            )}
          </Section>

          {/* === ACTIONS === */}
          <Text style={styles.groupLabel}>{tr("תלוש וייצוא")}</Text>
          <View style={styles.actionsRow}>
            <TouchableOpacity style={styles.actionBtn} onPress={handleOpenPdf} activeOpacity={0.7}>
              <Ionicons name="document-text-outline" size={18} color={T.accent} />
              <Text style={styles.actionBtnText}>{tr("תלוש מלא")}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.actionBtn} onPress={handleExportExcel} activeOpacity={0.7}>
              <Ionicons name="grid-outline" size={18} color={T.accent} />
              <Text style={styles.actionBtnText}>{tr("ייצוא לאקסל")}</Text>
            </TouchableOpacity>
          </View>

          {Platform.OS === "ios" && (
            <View style={styles.pocketBox}>
              <Text style={styles.pocketTitle}>{tr("שליחת המשכורת ל־PocketFlow")}</Text>
              <Text style={styles.pocketHint}>
                {pocketFinal
                  ? tr("PocketFlow ייפתח עם הכנסה מוכנה לאישור. אפשר לתקן את הסכום לפי התלוש.")
                  : tr("החודש עדיין פתוח, ולכן הסכום יישלח כהכנסה צפויה. שליחה נוספת בסוף החודש תעדכן אותה.")}
              </Text>
              <View style={styles.pocketRow}>
                <TextInput
                  style={styles.pocketInput}
                  value={pocketValue}
                  onChangeText={setPocketAmount}
                  keyboardType="decimal-pad"
                  placeholder={tr("סכום")}
                  placeholderTextColor={T.textPlaceholder}
                  accessibilityLabel={tr("סכום לשליחה ל־PocketFlow")}
                />
                <TouchableOpacity
                  style={[styles.pocketSend, !pocketParsed && styles.pocketSendDisabled]}
                  onPress={handleSendToPocketFlow}
                  disabled={!pocketParsed}
                  activeOpacity={0.7}
                >
                  <Text style={styles.pocketSendText}>{tr("שליחה")}</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          <Text style={styles.disclaimer}>
            {tr("סימולציה בלבד — אינו תלוש שכר רשמי")}
          </Text>
        </SheetScrollView>
      </SafeAreaView>

      </View>

      {/* In-app HTML payslip viewer */}
      <SwipeSheet
        visible={webViewVisible}
        onClose={() => setWebViewVisible(false)}
        backgroundColor={T.cardBg}
      >
        {({ dragHandlers: viewerDrag }) => (
        <SafeAreaView style={{ flex: 1, backgroundColor: T.cardBg }}>
          <View style={styles.webViewHeader} {...viewerDrag}>
            <TouchableOpacity onPress={() => setWebViewVisible(false)} activeOpacity={0.7}>
              <Text style={styles.webViewClose}>{tr("סגור")}</Text>
            </TouchableOpacity>
            <Text style={styles.webViewTitle}>{tr("תלוש שכר")}</Text>
            <TouchableOpacity onPress={handleSharePdf} activeOpacity={0.7}>
              <Text style={styles.webViewShare}>{tr("שתף")}</Text>
            </TouchableOpacity>
          </View>
          <WebView
            source={{ html: buildPayslipHtml() }}
            style={{ flex: 1 }}
            originWhitelist={["*"]}
            showsVerticalScrollIndicator={false}
          />
        </SafeAreaView>
        )}
      </SwipeSheet>

      </>
      )}
    </SwipeSheet>
  );
}

// --- Sub-components ---

const SummaryBadge = ({ icon, label, value, color }) => (
  <View style={[styles.badge, { borderColor: color + "40", backgroundColor: color + "15" }]}>
    <Ionicons name={icon} size={14} color={color} />
    <Text style={[styles.badgeValue, { color }]}>{value}</Text>
    <Text style={styles.badgeLabel}>{label}</Text>
  </View>
);

// A card whose header (title + total) is always shown; tap to show the rows.
const Section = ({ icon, title, subtitle, total, totalColor, children }) => {
  const [open, setOpen] = useState(false);
  const toggle = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setOpen((o) => !o);
  };
  return (
    <View style={styles.sectionCard}>
      <TouchableOpacity
        style={styles.sectionHeader}
        onPress={toggle}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
      >
        <View style={styles.sectionIcon}>
          <Ionicons name={icon} size={16} color={T.accent} />
        </View>
        <View style={styles.sectionTitleWrap}>
          <Text style={styles.sectionTitle}>{title}</Text>
          {!!subtitle && <Text style={styles.sectionSubtitle}>{subtitle}</Text>}
        </View>
        {!!total && (
          <Text style={[styles.sectionTotal, totalColor && { color: totalColor }]}>{total}</Text>
        )}
        <Ionicons
          name={open ? "chevron-up" : "chevron-down"}
          size={18}
          color={T.textMuted}
        />
      </TouchableOpacity>
      {open && <View style={styles.sectionBody}>{children}</View>}
    </View>
  );
};

const InfoRow = ({ label, value }) => (
  <View style={styles.employerRow}>
    <Text style={styles.infoValue}>{value}</Text>
    <Text style={styles.employerLabel}>{label}</Text>
  </View>
);

const TableHeader = () => (
  <View style={[styles.tableRow, styles.tableHeaderRow]}>
    <Text style={[styles.tableCell, styles.tableHeaderText, styles.cellDesc]}>{tr("תיאור")}</Text>
    <Text style={[styles.tableCell, styles.tableHeaderText, styles.cellQty]}>{tr("כמות")}</Text>
    <Text style={[styles.tableCell, styles.tableHeaderText, styles.cellRate]}>{tr("תעריף")}</Text>
    <Text style={[styles.tableCell, styles.tableHeaderText, styles.cellAmount]}>{tr("סכום")}</Text>
  </View>
);

const TableRow = ({ label, qty, rate, amount }) => (
  <View style={styles.tableRow}>
    <Text style={[styles.tableCell, styles.cellDesc]}>{label}</Text>
    <Text style={[styles.tableCell, styles.cellQty, styles.qtyText]}>{qty}</Text>
    <Text style={[styles.tableCell, styles.cellRate, styles.rateText]}>{rate}</Text>
    <Text style={[styles.tableCell, styles.cellAmount, styles.amountText]}>
      {amount < 0 ? `−₪${fmt(-amount)}` : `₪${fmt(amount)}`}
    </Text>
  </View>
);

const DeductionRow = ({ label, note, amount }) => (
  <View style={styles.tableRow}>
    <View style={styles.deductionDesc}>
      <Text style={styles.deductionLabel}>{label}</Text>
      {note ? <Text style={styles.deductionNote}>{note}</Text> : null}
    </View>
    <Text style={[styles.tableCell, styles.cellAmountFull, styles.deductionAmount]}>
      −₪{fmt(amount)}
    </Text>
  </View>
);

const EmployerRow = ({ label, amount }) => (
  <View style={styles.employerRow}>
    <Text style={styles.employerAmount}>₪{fmt(amount)}</Text>
    <Text style={styles.employerLabel}>{label}</Text>
  </View>
);

// --- Styles ---

const styles = themedStyles(() => StyleSheet.create({
  animatedWrapper: { flex: 1 },
  wrapper: { flex: 1, backgroundColor: T.bg },
  appHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: T.accent,
  },
  headerCenter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  headerTitle: { color: "#fff", fontSize: 16, fontWeight: "700" },
  scroll: { padding: 16, paddingBottom: 48 },

  // Group label above the actions
  groupLabel: {
    color: T.textSecondary,
    fontSize: 12,
    fontWeight: "700",
    textAlign: "right",
    marginTop: 22,
    marginBottom: 8,
    marginHorizontal: 4,
  },
  actionsRow: { flexDirection: "row-reverse", gap: 10 },
  actionBtn: {
    flex: 1,
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 13,
    borderRadius: T.radiusMd,
    borderWidth: 1,
    borderColor: T.accent,
    backgroundColor: T.cardBg,
  },
  actionBtnText: { color: T.accent, fontSize: 15, fontWeight: "600" },
  pocketBox: {
    marginTop: 12,
    padding: 14,
    borderRadius: T.radiusMd,
    borderWidth: 1,
    borderColor: T.border,
    backgroundColor: T.cardBg,
  },
  pocketTitle: { fontSize: 15, fontWeight: "700", color: T.text, textAlign: "right" },
  pocketHint: { fontSize: 12, color: T.textSecondary, textAlign: "right", marginTop: 4, lineHeight: 17 },
  pocketRow: { flexDirection: "row-reverse", alignItems: "center", gap: 10, marginTop: 10 },
  pocketInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: T.text,
    textAlign: "left",
  },
  pocketSend: { backgroundColor: T.accent, borderRadius: 10, paddingHorizontal: 18, paddingVertical: 11 },
  pocketSendDisabled: { opacity: 0.4 },
  pocketSendText: { color: "#fff", fontSize: 15, fontWeight: "700" },

  // Summary card
  heroCard: {
    backgroundColor: T.cardBg,
    borderRadius: T.radiusLg,
    paddingVertical: 22,
    paddingHorizontal: 18,
    alignItems: "center",
    ...T.shadows.md,
  },
  heroMonth: { color: T.text, fontSize: 15, fontWeight: "800" },
  heroPeriod: { color: T.textMuted, fontSize: 12, marginTop: 2 },
  heroSplit: {
    flexDirection: "row-reverse",
    alignSelf: "stretch",
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: T.divider,
  },
  heroSplitItem: { flex: 1, alignItems: "center" },
  heroSplitDivider: { width: 1, backgroundColor: T.divider },
  heroSplitLabel: { color: T.textSecondary, fontSize: 12 },
  heroSplitValue: { color: T.text, fontSize: 17, fontWeight: "800", marginTop: 2 },

  // Summary badges
  summaryRow: {
    flexDirection: "row-reverse",
    justifyContent: "center",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 16,
  },
  badge: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
  },
  badgeValue: { fontSize: 13, fontWeight: "700" },
  badgeLabel: { fontSize: 11, color: T.textSecondary },

  // Collapsible sections
  sectionCard: {
    backgroundColor: T.cardBg,
    borderRadius: T.radiusMd,
    marginTop: 12,
    ...T.shadows.sm,
  },
  sectionHeader: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  sectionIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: T.accentLight,
    alignItems: "center",
    justifyContent: "center",
  },
  sectionTitleWrap: { flex: 1 },
  sectionTitle: { color: T.text, fontSize: 15, fontWeight: "700", textAlign: "right" },
  sectionSubtitle: { color: T.textMuted, fontSize: 11, textAlign: "right", marginTop: 1 },
  sectionTotal: { color: T.accent, fontSize: 15, fontWeight: "800" },
  sectionBody: {
    borderTopWidth: 1,
    borderTopColor: T.divider,
    paddingHorizontal: 14,
    paddingBottom: 6,
  },
  infoValue: { color: T.text, fontSize: 13, fontWeight: "600" },

  // Table
  tableRow: {
    flexDirection: "row-reverse",
    borderBottomWidth: 1,
    borderBottomColor: T.divider,
    alignItems: "center",
    minHeight: 34,
  },
  tableHeaderRow: { backgroundColor: T.tint },
  tableCell: { paddingHorizontal: 6, paddingVertical: 6 },
  tableHeaderText: {
    color: T.textSecondary,
    fontSize: 10,
    fontWeight: "700",
    textAlign: "center",
  },
  cellDesc: { flex: 2.5, color: T.text, fontSize: 12, textAlign: "right" },
  cellQty: { flex: 1.5, textAlign: "center", color: T.textSecondary, fontSize: 11 },
  cellRate: { flex: 1.5, textAlign: "center", color: T.textSecondary, fontSize: 11 },
  cellAmount: { flex: 1.5, textAlign: "left" },
  cellDescFull: { flex: 3, color: T.text, fontSize: 12, textAlign: "right" },
  cellAmountFull: { flex: 1.5, textAlign: "left" },
  amountText: { color: T.accent, fontSize: 12, fontWeight: "700", textAlign: "left" },
  rateText: { color: T.textSecondary, fontSize: 11, textAlign: "center" },
  qtyText: { color: T.textSecondary, fontSize: 11, textAlign: "center" },
  deductionAmount: { color: T.red, fontSize: 12, fontWeight: "700" },
  deductionDesc: { flex: 3, paddingHorizontal: 6, paddingVertical: 6 },
  deductionLabel: { color: T.text, fontSize: 12, textAlign: "right" },
  deductionNote: { color: T.textSecondary, fontSize: 10, textAlign: "right", marginTop: 2 },

  // Employer contributions
  employerRow: {
    flexDirection: "row-reverse",
    justifyContent: "space-between",
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: T.divider,
  },
  employerLabel: { color: T.textSecondary, fontSize: 13 },
  employerAmount: { color: T.textSecondary, fontSize: 13, fontWeight: "600" },
  // Net pay (inside the summary card)
  netLabel: {
    color: T.accentDark,
    fontSize: 13,
    fontWeight: "700",
    marginTop: 18,
  },
  netValue: {
    color: T.accent,
    fontSize: 42,
    fontWeight: "900",
    letterSpacing: -0.5,
  },
  webViewHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: T.divider,
    backgroundColor: T.cardBg,
  },
  webViewTitle: {
    color: T.text,
    fontSize: 16,
    fontWeight: "700",
  },
  webViewClose: {
    color: T.accent,
    fontSize: 15,
  },
  webViewShare: {
    color: T.accent,
    fontSize: 15,
    fontWeight: "600",
  },
  disclaimer: {
    textAlign: "center",
    color: T.textMuted,
    fontSize: 11,
    marginTop: 20,
  },

  // Drag-to-close handle
  dragHandle: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 8,
    backgroundColor: T.accent,
  },
  dragIndicator: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.5)",
  },
}));
