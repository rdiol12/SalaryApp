import React, { useState } from "react";
import { shiftPayPercent } from "../../utils/shiftUtils.js";
import { View, StyleSheet, TouchableOpacity } from "react-native";
import Text from "../../../../shared/i18n/Text";
import Ionicons from "../../../../shared/i18n/Ionicons";
import { darkTheme as T, themedStyles } from "../../../../shared/theme.js";
import { computeTieredBreakdown } from "../../utils/overtimeUtils.js";
import { getHourlyRate, isGlobalWorker } from "../../utils/employment.js";
import { t } from "../../../../shared/i18n";

/**
 * Earnings breakdown section showing overtime and total tiers.
 */
export default function EarningsBreakdown({ shift, config, date }) {
  const [expanded, setExpanded] = useState(true);

  const rate = getHourlyRate(config);
  const hoursOnly = isGlobalWorker(config);
  const percent = shiftPayPercent(shift, date || shift.date);
  const hours = Number(shift.totalHours || 0);
  const breakdown = computeTieredBreakdown(hours, rate, percent, config);

  return (
    <>
      <View style={styles.header}>
        <Text style={styles.label}>{t("שעות נוספות")}</Text>
        <TouchableOpacity
          onPress={() => setExpanded(!expanded)}
          activeOpacity={0.7}
        >
          <Ionicons
            name={expanded ? "chevron-up" : "chevron-down"}
            size={16}
            color={T.textSecondary}
          />
        </TouchableOpacity>
      </View>

      {expanded && (
        <View style={styles.card}>
          {breakdown.length === 0 ? (
            <Text style={styles.emptyText}>{t("אין שעות נוספות")}</Text>
          ) : (
            breakdown.map((b, idx) => (
              <View key={`${b.from}-${b.to}-${idx}`} style={styles.row}>
                {!hoursOnly && (
                  <Text style={styles.amount}>₪{Math.round(b.amount)}</Text>
                )}
                <Text style={styles.details}>
                  {b.to === null ? t("מעל {0}", b.from) : `${b.from}–${b.to}`}{t(" שעות ·")}{" "}
                  {Math.round(b.multiplier * 100)}%
                </Text>
                <Text style={styles.hours}>{b.hours.toFixed(2)}{t(" שעות")}</Text>
              </View>
            ))
          )}
        </View>
      )}
    </>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  header: {
    marginTop: 16,
    marginBottom: 6,
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
  },
  label: {
    color: T.textSecondary,
    fontSize: 12,
    fontWeight: "600",
  },
  card: {
    backgroundColor: T.cardBg,
    borderRadius: T.radiusMd,
    borderWidth: 1,
    borderColor: T.border,
    overflow: "hidden",
  },
  emptyText: {
    color: T.textMuted,
    fontSize: 12,
    textAlign: "right",
    padding: 12,
  },
  row: {
    flexDirection: "row-reverse",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: T.divider,
  },
  details: {
    color: T.textSecondary,
    fontSize: 11,
  },
  amount: {
    color: T.text,
    fontSize: 12,
    fontWeight: "700",
  },
  hours: {
    color: T.textMuted,
    fontSize: 11,
  },
}));
