import React from "react";
import { View, Text, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { darkTheme as T, themedStyles } from "../../constants/theme.js";

/**
 * Where this month's income sits in the job's tax rates. A main job uses the
 * regular brackets. An additional job is withheld at a flat rate, or at the
 * tax coordination's rates (one rate up to a monthly amount, another above).
 */
const pctText = (r) => `${Math.round((r || 0) * 1000) / 10}%`;

const flatRates = (stats) => {
  const taxable = stats.taxInfo.taxable;
  const label = stats.taxMode === "coordinated" ? " (תיאום מס)" : " (עבודה נוספת)";
  const threshold = stats.coordinationThreshold;
  if (!(threshold > 0)) {
    return {
      title: `שיעור מס: ${pctText(stats.flatTaxRate)}${label}`,
      progress: 1,
      footer: "שיעור קבוע על כל ההכנסה מעבודה זו",
    };
  }
  // Counted from the coordination's start month to the end of the year.
  const used = stats.coordinationUsed ?? taxable;
  const above = used > threshold;
  return {
    title: `שיעור מס: ${pctText(above ? stats.coordinationAboveRate : stats.flatTaxRate)}${label}`,
    progress: Math.min(used / threshold, 1),
    footer: above
      ? `הברוטו המצטבר (₪${Math.round(used).toLocaleString()}) עבר את ₪${Math.round(threshold).toLocaleString()}: ${pctText(stats.coordinationAboveRate)} על מה שמעל`
      : `מצטבר ₪${Math.round(used).toLocaleString()} מתוך ₪${Math.round(threshold).toLocaleString()}. עוד ₪${Math.round(threshold - used).toLocaleString()} עד ${pctText(stats.coordinationAboveRate)} מס`,
  };
};

export default function TaxBracketVisualizer({ taxInfo, stats }) {
  if (!taxInfo || !taxInfo.taxable) return null;

  if (stats && stats.taxMode && stats.taxMode !== "regular") {
    const { title, progress, footer } = flatRates(stats);
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <Ionicons name="receipt-outline" size={16} color={T.textSecondary} />
          <Text style={styles.title}>{title}</Text>
        </View>
        <View style={styles.progressTrack}>
          <View style={[styles.progressBar, { width: `${progress * 100}%` }]} />
        </View>
        <View style={styles.footer}>
          <Text style={styles.footerText}>{footer}</Text>
        </View>
      </View>
    );
  }

  const { taxable, currentBracketIndex, nextBracketLimit, brackets } = taxInfo;
  const currentBracket =
    brackets[currentBracketIndex] || brackets[brackets.length - 1];

  const currentLimit = brackets[currentBracketIndex - 1]?.limit || 0;
  const hasNext = nextBracketLimit && isFinite(nextBracketLimit);
  const range = hasNext ? nextBracketLimit - currentLimit : 1;
  const progressInBracket = hasNext
    ? Math.min((taxable - currentLimit) / (range || 1), 1)
    : 1;

  const safeLocale = (n) =>
    n && isFinite(n) ? Math.round(n).toLocaleString() : "0";

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Ionicons name="receipt-outline" size={16} color={T.textSecondary} />
        <Text style={styles.title}>
          מדרגת מס נוכחית: {currentBracket.rate * 100}%
        </Text>
      </View>

      <View style={styles.progressTrack}>
        <View
          style={[styles.progressBar, { width: `${progressInBracket * 100}%` }]}
        />
      </View>

      <View style={styles.footer}>
        <Text style={styles.footerText}>
          {hasNext
            ? `עוד ₪${safeLocale(nextBracketLimit - taxable)} למדרגה הבאה (${Math.round((brackets[currentBracketIndex + 1]?.rate || 0) * 100)}%)`
            : "הגעת למדרגת המס הגבוהה ביותר המחושבת"}
        </Text>
      </View>
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  container: {
    backgroundColor: T.cardBgElevated,
    borderRadius: T.radiusMd,
    padding: 12,
    marginTop: 8,
    borderWidth: 1,
    borderColor: T.border,
  },
  header: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 6,
    marginBottom: 8,
  },
  title: {
    color: T.text,
    fontSize: 13,
    fontWeight: "600",
  },
  progressTrack: {
    height: 8,
    backgroundColor: T.border,
    borderRadius: 4,
    overflow: "hidden",
  },
  progressBar: {
    height: "100%",
    backgroundColor: T.accent,
    borderRadius: 4,
  },
  footer: {
    marginTop: 6,
  },
  footerText: {
    color: T.textMuted,
    fontSize: 11,
    textAlign: "right",
  },
}));
