import React from "react";
import { View, StyleSheet } from "react-native";
import Text from "../../../shared/i18n/Text";
import { darkTheme as T, themedStyles } from "../../../shared/theme.js";
import { t } from "../../../shared/i18n";

export default function GoalProgressBar({
  current,
  goal,
  label = "התקדמות ליעד",
  unit = "₪",
}) {
  const goalNum = parseFloat(goal) || 1;
  const progress = Math.min(current / goalNum, 1);
  const isGoalReached = progress >= 1;
  const barColor = isGoalReached ? T.green : T.accent;

  const safeLocale = (n) =>
    n && isFinite(n) ? Math.round(n).toLocaleString() : "0";

  return (
    <View style={styles.container}>
      <View style={styles.labelRow}>
        <Text style={styles.label}>{label}</Text>
        <Text style={[styles.percent, { color: barColor }]}>
          {Math.round(progress * 100)}%
        </Text>
      </View>
      <View style={styles.track}>
        <View
          style={[
            styles.bar,
            { width: `${progress * 100}%`, backgroundColor: barColor },
          ]}
        />
      </View>
      <View style={styles.amountRow}>
        <Text style={styles.amountText}>{unit}{safeLocale(current)}</Text>
        <Text style={styles.goalText}>{t("מתוך ")}{unit}{safeLocale(goalNum)}</Text>
      </View>
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  container: {
    marginVertical: 16,
  },
  labelRow: {
    flexDirection: "row-reverse",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  label: {
    color: T.text,
    fontWeight: "600",
    fontSize: 14,
  },
  percent: {
    fontWeight: "700",
    fontSize: 14,
  },
  track: {
    height: 14,
    backgroundColor: T.cardBgElevated,
    borderRadius: 7,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: T.border,
  },
  bar: {
    height: "100%",
    borderRadius: 7,
  },
  amountRow: {
    flexDirection: "row-reverse",
    justifyContent: "space-between",
    marginTop: 6,
  },
  amountText: {
    color: T.textSecondary,
    fontSize: 12,
  },
  goalText: {
    color: T.textMuted,
    fontSize: 12,
  },
}));
