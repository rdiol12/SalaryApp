import React from "react";
import {
  View,
  StyleSheet,
  TextInput,
  Switch,
  TouchableOpacity,
} from "react-native";
import Text from "../../../../shared/i18n/Text";
import { ensureNotificationPermission } from "../../../../shared/notifications.js";
import { darkTheme as T, themedStyles } from "../../../../shared/theme.js";
import Ionicons from "../../../../shared/i18n/Ionicons";
import {
  EMPLOYMENT_HOURLY,
  EMPLOYMENT_GLOBAL,
  DEFAULT_STANDARD_MONTHLY_HOURS,
  isGlobalWorker,
  isGlobalOvertimeIncluded,
  getHourlyRate,
} from "../../utils/employment.js";
import {
  WEEKDAY_LABELS,
  getWorkDays,
  isDailyTargetReminderOn,
} from "../../utils/dailyTarget.js";
import { t } from "../../../../shared/i18n";

const Section = ({ title, icon, helper, children }) => (
  <View style={styles.section}>
    <View style={styles.sectionHeader}>
      <Ionicons name={icon} size={16} color={T.accent} />
      <Text style={styles.sectionTitle}>{title}</Text>
    </View>
    {helper ? <Text style={styles.sectionHelper}>{helper}</Text> : null}
    <View style={styles.card}>{children}</View>
  </View>
);

const SettingRow = ({
  label,
  value,
  onChange,
  keyboardType = "numeric",
  helper,
  suffix,
  fullWidth,
  error,
}) => (
  <View style={styles.settingRow}>
    <View style={styles.settingText}>
      <Text style={styles.label}>{label}</Text>
      {helper ? <Text style={styles.helperText}>{helper}</Text> : null}
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
    <View
      style={[
        styles.valueWrap,
        fullWidth && styles.valueWrapFull,
        error && styles.inputError,
      ]}
    >
      {suffix ? <Text style={styles.suffix}>{suffix}</Text> : null}
      <TextInput
        style={[styles.input, fullWidth && styles.inputFull]}
        value={String(value ?? "")}
        onChangeText={onChange}
        keyboardType={keyboardType}
        placeholderTextColor={T.textPlaceholder}
      />
    </View>
  </View>
);

const EmploymentTypePicker = ({ value, onChange }) => (
  <View style={styles.settingRow}>
    <View style={styles.settingText}>
      <Text style={styles.label}>{t("סוג העסקה")}</Text>
    </View>
    <View style={styles.segment}>
      {[
        { key: EMPLOYMENT_HOURLY, label: t("שעתי") },
        { key: EMPLOYMENT_GLOBAL, label: t("גלובלי") },
      ].map((opt) => {
        const active = value === opt.key;
        return (
          <TouchableOpacity
            key={opt.key}
            style={[styles.segmentBtn, active && styles.segmentBtnActive]}
            onPress={() => onChange(opt.key)}
            activeOpacity={0.7}
          >
            <Text
              style={[styles.segmentText, active && styles.segmentTextActive]}
            >
              {opt.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  </View>
);

export default function SettingsSalary({ config, onChange, errors }) {
  const isGlobal = isGlobalWorker(config);
  const impliedRate = getHourlyRate(config);
  return (
    <Section
      title={t("שכר ועבודה")}
      icon="cash-outline"
      helper={t("כל הערכים בשקלים (₪)")}
    >
      <EmploymentTypePicker
        value={isGlobal ? EMPLOYMENT_GLOBAL : EMPLOYMENT_HOURLY}
        onChange={(v) => onChange("employmentType", v)}
      />
      <View style={styles.cardDivider} />
      {isGlobal ? (
        <>
          <SettingRow
            label={t("שכר חודשי גלובלי")}
            value={config.monthlySalary}
            onChange={(v) => onChange("monthlySalary", v)}
            suffix="₪"
            helper={t("ברוטו חודשי קבוע")}
            error={errors.monthlySalary}
          />
          <View style={styles.cardDivider} />
          <SettingRow
            label={t("שעות תקן בחודש")}
            value={config.standardMonthlyHours ?? String(DEFAULT_STANDARD_MONTHLY_HOURS)}
            onChange={(v) => onChange("standardMonthlyHours", v)}
            helper={t("לחישוב ערך שעה: ₪{0} לשעה", impliedRate.toFixed(2))}
            error={errors.standardMonthlyHours}
          />
          <View style={styles.cardDivider} />
          <View style={styles.settingRow}>
            <View style={styles.settingText}>
              <Text style={styles.label}>{t("שעות נוספות כלולות בשכר")}</Text>
              <Text style={styles.helperText}>
                {t("כבוי = שעות נוספות משולמות בנוסף לפי מדרגות השעות הנוספות")}
              </Text>
            </View>
            <Switch
              value={isGlobalOvertimeIncluded(config)}
              onValueChange={(v) => onChange("globalOvertimeIncluded", v)}
              trackColor={{ false: T.border, true: T.green }}
              thumbColor="#fff"
            />
          </View>
          <View style={styles.cardDivider} />
          <View style={styles.settingRow}>
            <View style={styles.settingText}>
              <Text style={styles.label}>{t("ספירת שעות לילה")}</Text>
              <Text style={styles.helperText}>
                {t("מציג כמה שעות עבדת בין 22:00 ל־06:00. משמרת עם שעתיים לפחות בטווח הזה נחשבת משמרת לילה")}
              </Text>
            </View>
            <Switch
              value={config.countNightHours !== false}
              onValueChange={(v) => onChange("countNightHours", v)}
              trackColor={{ false: T.border, true: T.green }}
              thumbColor="#fff"
            />
          </View>
          <View style={styles.cardDivider} />
          <SettingRow
            label={t("מינימום שעות שבועי")}
            value={config.minWeeklyHours ?? ""}
            onChange={(v) => onChange("minWeeklyHours", v)}
            helper={t("לפי החוזה. ריק = ללא מינימום")}
            error={errors.minWeeklyHours}
          />
          <View style={styles.cardDivider} />
          <SettingRow
            label={t("מינימום שעות חודשי")}
            value={config.minMonthlyHours ?? ""}
            onChange={(v) => onChange("minMonthlyHours", v)}
            helper={t("לפי החוזה. ריק = ללא מינימום")}
            error={errors.minMonthlyHours}
          />
          <View style={styles.cardDivider} />
          <View style={styles.workDaysBlock}>
            <Text style={styles.label}>{t("ימי עבודה בשבוע")}</Text>
            <Text style={styles.helperText}>
              {t("לפי הימים האלה האפליקציה מחשבת כמה שעות צריך לעבוד כל יום כדי להגיע למינימום")}
            </Text>
            <View style={styles.workDaysRow}>
              {WEEKDAY_LABELS.map((label, day) => {
                const selected = getWorkDays(config).includes(day);
                return (
                  <TouchableOpacity
                    key={day}
                    style={[styles.dayChip, selected && styles.dayChipOn]}
                    onPress={() => {
                      const current = getWorkDays(config);
                      const next = selected
                        ? current.filter((d) => d !== day)
                        : [...current, day].sort();
                      onChange("workDays", next);
                    }}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.dayChipText, selected && styles.dayChipTextOn]}>
                      {label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
          <View style={styles.cardDivider} />
          <View style={styles.settingRow}>
            <View style={styles.settingText}>
              <Text style={styles.label}>{t("התראה כשמגיעים ליעד היומי")}</Text>
              <Text style={styles.helperText}>
                {t("כשמתחילים משמרת בשעון, תגיע התראה בשעה שבה השלמת את השעות הנדרשות להיום")}
              </Text>
            </View>
            <Switch
              value={isDailyTargetReminderOn(config)}
              onValueChange={(v) => {
                onChange("dailyTargetReminder", v);
                if (v) ensureNotificationPermission();
              }}
              trackColor={{ false: T.border, true: T.green }}
              thumbColor="#fff"
            />
          </View>
        </>
      ) : (
        <SettingRow
          label={t("שכר שעתי")}
          value={config.hourlyRate}
          onChange={(v) => onChange("hourlyRate", v)}
          suffix="₪"
          error={errors.hourlyRate}
        />
      )}
      <View style={styles.cardDivider} />
      <SettingRow
        label={t("נסיעות יומי")}
        value={config.travelDaily}
        onChange={(v) => onChange("travelDaily", v)}
        suffix="₪"
        helper={t("נוסף לכל יום עבודה")}
        error={errors.travelDaily}
      />
      <View style={styles.cardDivider} />
      <SettingRow
        label={t("נסיעות חודשי קבוע")}
        value={config.travelMonthlyFixed}
        onChange={(v) => onChange("travelMonthlyFixed", v)}
        suffix="₪"
        helper={t("למשל חופשי חודשי. אם מולא, מחליף את הנסיעות היומיות")}
        error={errors.travelMonthlyFixed}
      />
      <View style={styles.cardDivider} />
      <SettingRow
        label={t("יעד חודשי")}
        value={config.monthlyGoal}
        onChange={(v) => onChange("monthlyGoal", v)}
        suffix="₪"
        error={errors.monthlyGoal}
      />
    </Section>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  workDaysBlock: {
    paddingVertical: 12,
    paddingHorizontal: 12,
    alignItems: "flex-end",
  },
  workDaysRow: {
    flexDirection: "row-reverse",
    gap: 6,
    marginTop: 10,
    alignSelf: "stretch",
    justifyContent: "space-between",
  },
  dayChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: T.border,
    alignItems: "center",
  },
  dayChipOn: {
    backgroundColor: T.accent,
    borderColor: T.accent,
  },
  dayChipText: {
    color: T.textSecondary,
    fontSize: 13,
    fontWeight: "700",
  },
  dayChipTextOn: {
    color: "#fff",
  },
  section: { marginBottom: 16 },
  sectionHeader: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 6,
    marginBottom: 6,
  },
  sectionTitle: { color: T.text, fontSize: 13, fontWeight: "700" },
  sectionHelper: {
    color: T.textSecondary,
    fontSize: 11,
    marginBottom: 8,
    textAlign: "right",
  },
  card: {
    backgroundColor: T.cardBg,
    borderRadius: T.radiusMd,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: T.border,
  },
  cardDivider: { height: 1, backgroundColor: T.divider, marginRight: 12 },
  settingRow: {
    flexDirection: "row-reverse",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 12,
    gap: 8,
  },
  settingText: { flex: 1, alignItems: "flex-end" },
  label: { color: T.text, fontSize: 13, fontWeight: "600", textAlign: "right" },
  helperText: {
    color: T.textSecondary,
    fontSize: 11,
    marginTop: 2,
    textAlign: "right",
  },
  errorText: {
    color: T.red,
    fontSize: 11,
    marginTop: 2,
    textAlign: "right",
  },
  valueWrap: {
    flexDirection: "row-reverse",
    alignItems: "center",
    backgroundColor: T.inputBg,
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: T.border,
    minWidth: 110,
  },
  valueWrapFull: { flex: 1, justifyContent: "space-between" },
  inputError: { borderColor: T.red },
  suffix: { color: T.textSecondary, fontSize: 12, marginLeft: 6 },
  input: {
    color: T.accent,
    fontSize: 14,
    fontWeight: "700",
    textAlign: "left",
    minWidth: 60,
  },
  inputFull: { flex: 1 },
  segment: {
    flexDirection: "row-reverse",
    backgroundColor: T.inputBg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: T.border,
    padding: 2,
  },
  segmentBtn: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 14 },
  segmentBtnActive: { backgroundColor: T.accent },
  segmentText: { color: T.textSecondary, fontSize: 13, fontWeight: "600" },
  segmentTextActive: { color: "#fff" },
}));
