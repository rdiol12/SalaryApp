import React from "react";
import { View, StyleSheet, Switch, TouchableOpacity } from "react-native";
import Text from "../../../../shared/i18n/Text";
import Ionicons from "../../../../shared/i18n/Ionicons";
import { darkTheme as T, themedStyles } from "../../../../shared/theme.js";
import { getWorkAlertSettings } from "../../utils/workAlert.js";
import { ensureNotificationPermission } from "../../../../shared/notifications.js";
import { t } from "../../../../shared/i18n";

const THRESHOLDS = [7, 8, 8.5, 9, 10, 12];
const LEADS = [
  { v: 0, label: "בדיוק בזמן" },
  { v: 10, label: "10 דק׳ לפני" },
  { v: 15, label: "15 דק׳ לפני" },
  { v: 30, label: "30 דק׳ לפני" },
];
const REPEATS = [
  { v: 0, label: "ללא" },
  { v: 10, label: "כל 10 דק׳" },
  { v: 15, label: "כל 15 דק׳" },
  { v: 30, label: "כל 30 דק׳" },
  { v: 60, label: "כל שעה" },
];
const COUNTS = [1, 2, 3, 5];

const Chips = ({ options, value, onSelect }) => (
  <View style={styles.chips}>
    {options.map((o) => {
      const active = o.v === value;
      return (
        <TouchableOpacity
          key={String(o.v)}
          style={[styles.chip, active && styles.chipActive]}
          onPress={() => onSelect(o.v)}
          activeOpacity={0.7}
        >
          <Text style={[styles.chipText, active && styles.chipTextActive]}>
            {o.label}
          </Text>
        </TouchableOpacity>
      );
    })}
  </View>
);

/** Person-level setting: alert when a running shift reaches N hours. */
export default function SettingsWorkAlert({ config, onChange }) {
  const s = getWorkAlertSettings(config);
  const set = (field, value) =>
    onChange("workAlert", { ...s, [field]: value });

  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <Ionicons name="notifications-outline" size={16} color={T.accent} />
        <Text style={styles.title}>{t("התראת שעות עבודה")}</Text>
      </View>
      <Text style={styles.helper}>
        {t("כשמשמרת פועלת בשעון, תקבל התראה כשתגיע למספר השעות. בימים שהבוס אישר שעות נוספות, סמן זאת בשעון המשמרת ולא תקבל תזכורות לסיים.")}
      </Text>
      <View style={styles.card}>
        <View style={styles.row}>
          <Switch
            value={s.enabled}
            onValueChange={(v) => {
              set("enabled", v);
              // Ask right away, not only when a shift reaches the alert.
              if (v) ensureNotificationPermission();
            }}
            trackColor={{ false: T.border, true: T.green }}
            thumbColor="#fff"
          />
          <Text style={styles.label}>{t("התראה כשמגיעים לשעות")}</Text>
        </View>

        {s.enabled && (
          <>
            <View style={styles.divider} />
            <View style={styles.block}>
              <Text style={styles.label}>{t("אחרי כמה שעות")}</Text>
              <Chips
                options={THRESHOLDS.map((h) => ({ v: h, label: t("{0} ש׳", h) }))}
                value={s.thresholdHours}
                onSelect={(v) => set("thresholdHours", v)}
              />
            </View>
            <View style={styles.divider} />
            <View style={styles.block}>
              <Text style={styles.label}>{t("מתי להתריע")}</Text>
              <Chips
                options={LEADS}
                value={s.leadMinutes}
                onSelect={(v) => set("leadMinutes", v)}
              />
            </View>
            <View style={styles.divider} />
            <View style={styles.block}>
              <Text style={styles.label}>{t("תזכורות אחרי שעברת")}</Text>
              <Chips
                options={REPEATS}
                value={s.repeatMinutes}
                onSelect={(v) => set("repeatMinutes", v)}
              />
              {s.repeatMinutes > 0 && (
                <>
                  <Text style={[styles.label, { marginTop: 10 }]}>
                    {t("כמה תזכורות")}
                  </Text>
                  <Chips
                    options={COUNTS.map((c) => ({ v: c, label: String(c) }))}
                    value={s.repeatCount}
                    onSelect={(v) => set("repeatCount", v)}
                  />
                </>
              )}
            </View>
          </>
        )}
      </View>
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  section: { marginBottom: 16 },
  header: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 6,
    marginBottom: 6,
  },
  title: { color: T.text, fontSize: 13, fontWeight: "700" },
  helper: {
    color: T.textSecondary,
    fontSize: 11,
    textAlign: "right",
    marginBottom: 6,
  },
  card: {
    backgroundColor: T.cardBg,
    borderRadius: T.radiusMd,
    borderWidth: 1,
    borderColor: T.border,
    overflow: "hidden",
  },
  divider: { height: 1, backgroundColor: T.divider, marginRight: 12 },
  row: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  block: { paddingVertical: 12, paddingHorizontal: 14 },
  label: { color: T.text, fontSize: 14, textAlign: "right" },
  chips: {
    flexDirection: "row-reverse",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 8,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: T.border,
  },
  chipActive: { backgroundColor: T.accent, borderColor: T.accent },
  chipText: { color: T.textSecondary, fontSize: 12, fontWeight: "600" },
  chipTextActive: { color: "#fff" },
}));
