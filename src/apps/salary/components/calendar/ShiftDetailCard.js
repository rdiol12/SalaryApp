import React from "react";
import { shiftPayPercent } from "../../utils/shiftUtils.js";
import { View, StyleSheet, TouchableOpacity, Alert } from "react-native";
import Text from "../../../../shared/i18n/Text";
import Animated, {
  FadeInDown,
  useAnimatedStyle,
} from "react-native-reanimated";
import Swipeable from "react-native-gesture-handler/ReanimatedSwipeable";
import { LinearGradient } from "expo-linear-gradient";
import Ionicons from "../../../../shared/i18n/Ionicons";
import { darkTheme as T, themedStyles } from "../../../../shared/theme.js";
import { computeTieredBreakdown } from "../../utils/overtimeUtils.js";
import { getHourlyRate, isGlobalWorker } from "../../utils/employment.js";
import {
  getShiftCustomColor,
  getShiftColorLabel,
} from "../../utils/shiftColors.js";
import { t } from "../../../../shared/i18n";

function SwipeAction({ progress, children }) {
  const style = useAnimatedStyle(() => ({
    opacity: progress.value > 0 ? 1 : 0,
  }));
  return (
    <Animated.View style={[styles.swipeActionWrap, style]}>
      {children}
    </Animated.View>
  );
}

/**
 * Shift detail card shown below calendar for selected date.
 * Premium Redesign with Gradients and Glassmorphism.
 */
export default function ShiftDetailCard({
  shift,
  selectedDate,
  config,
  earned,
  onDayPress,
  onDeleteShift,
}) {
  const rate = getHourlyRate(config);
  const hoursOnly = isGlobalWorker(config);
  const percent = shiftPayPercent(shift, selectedDate);
  const hours = Number(shift?.totalHours || 0);
  const customColor = getShiftCustomColor(shift);
  const overtimeBreakdown =
    shift && shift.type === "עבודה"
      ? computeTieredBreakdown(hours, rate, percent, config)
      : [];

  // The swipe actions sit behind the card. While the card fades in they
  // would show through as red and blue, so each one stays hidden until its
  // side is actually being swiped open.
  const renderSwipeRight = (progress) => (
    <SwipeAction progress={progress}>
      <TouchableOpacity
        style={styles.swipeDelete}
        onPress={() => {
          Alert.alert(t("מחיקה"), t("למחוק משמרת זו?"), [
            { text: t("ביטול"), style: "cancel" },
            {
              text: t("מחק"),
              style: "destructive",
              onPress: () => onDeleteShift?.(selectedDate),
            },
          ]);
        }}
        activeOpacity={0.7}
      >
        <Ionicons name="trash-outline" size={20} color="#fff" />
        <Text style={styles.swipeText}>{t("מחיקה")}</Text>
      </TouchableOpacity>
    </SwipeAction>
  );

  const renderSwipeLeft = (progress) => (
    <SwipeAction progress={progress}>
      <TouchableOpacity
        style={styles.swipeEdit}
        onPress={() => onDayPress(selectedDate)}
        activeOpacity={0.7}
      >
        <Ionicons name="create-outline" size={20} color="#fff" />
        <Text style={styles.swipeText}>{t("עדכון")}</Text>
      </TouchableOpacity>
    </SwipeAction>
  );

  if (!shift) return null;

  return (
    <Swipeable
      renderRightActions={renderSwipeRight}
      renderLeftActions={renderSwipeLeft}
    >
      <Animated.View
        entering={FadeInDown.duration(250)}
        style={styles.container}
      >
        <LinearGradient colors={[T.cardBg, T.cardBgElevated]} style={styles.card}>
          <View style={styles.header}>
            <View style={styles.headerRight}>
              <View style={styles.iconCircle}>
                <Ionicons name="time" size={18} color={T.accent} />
              </View>
              <View>
                <Text style={styles.headerTitle}>{t("פרטי משמרת")}</Text>
                <Text style={styles.headerSubtitle}>
                  {config?.hasMultipleJobs
                    ? `${config.jobName} · ${selectedDate}`
                    : selectedDate}
                </Text>
              </View>
            </View>

            <View style={styles.headerActions}>
              <TouchableOpacity
                style={styles.actionBtn}
                onPress={() => onDayPress(selectedDate)}
              >
                <Ionicons name="create-outline" size={18} color={T.accent} />
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.actionBtn, styles.deleteBtn]}
                onPress={() => {
                  Alert.alert(t("מחיקה"), t("למחוק משמרת זו?"), [
                    { text: t("ביטול"), style: "cancel" },
                    {
                      text: t("מחק"),
                      style: "destructive",
                      onPress: () => onDeleteShift?.(selectedDate),
                    },
                  ]);
                }}
              >
                <Ionicons name="trash-outline" size={18} color={T.red} />
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.mainInfo}>
            <View style={styles.timeBox}>
              <Text style={styles.timeLabel}>{t("סה\"כ שעות")}</Text>
              <Text style={styles.timeValue}>{shift.totalHours || "0.00"}</Text>
            </View>
            <View style={styles.verticalDivider} />
            <View style={styles.timeRangeBox}>
              <View style={styles.timeBit}>
                <Text style={styles.bitValue}>
                  {shift.startTime || "--:--"}
                </Text>
                <Text style={styles.bitLabel}>{t("התחלה")}</Text>
              </View>
              <Ionicons name="arrow-back" size={14} color={T.textMuted} />
              <View style={styles.timeBit}>
                <Text style={styles.bitValue}>{shift.endTime || "--:--"}</Text>
                <Text style={styles.bitLabel}>{t("סיום")}</Text>
              </View>
            </View>
          </View>

          <View style={styles.detailsGrid}>
            <DetailItem
              label={t("סוג")}
              value={shift.type || t("עבודה")}
              icon="bookmark-outline"
              color={T.accent}
            />
            <DetailItem
              label={t("תעריף")}
              value={`${Math.round(shiftPayPercent(shift, selectedDate) * 100)}%`}
              icon="flash-outline"
              color={T.orange}
            />
            {hoursOnly ? (
              <DetailItem
                label={t("שעות")}
                value={hours.toFixed(2)}
                icon="time-outline"
                color={T.green}
              />
            ) : (
              <DetailItem
                label={t("שכר")}
                value={`₪${earned}`}
                icon="cash-outline"
                color={T.green}
              />
            )}
          </View>

          {customColor ? (
            <View style={styles.colorTag}>
              <View style={[styles.colorTagDot, { backgroundColor: customColor }]} />
              <Text style={styles.colorTagText}>
                {getShiftColorLabel(config, customColor) || t("צבע מותאם")}
              </Text>
            </View>
          ) : null}

          {overtimeBreakdown.length > 0 && (
            <View style={styles.overtimeSection}>
              <Text style={styles.sectionTitle}>{t("פירוט שעות נוספות")}</Text>
              {overtimeBreakdown.map((b, idx) => (
                <View key={idx} style={styles.otRow}>
                  <Text style={styles.otHours}>{b.hours.toFixed(2)}{t(" שעות")}</Text>
                  <Text style={styles.otLabel}>
                    {b.multiplier * 100}% ({b.from}-{b.to || "∞"})
                  </Text>
                  {!hoursOnly && (
                    <Text style={styles.otValue}>₪{Math.round(b.amount)}</Text>
                  )}
                </View>
              ))}
            </View>
          )}

          {shift.notes ? (
            <View style={styles.notesSection}>
              <Text style={styles.notesLabel}>{t("הערות:")}</Text>
              <Text style={styles.notesText}>{shift.notes}</Text>
            </View>
          ) : null}
        </LinearGradient>
      </Animated.View>
    </Swipeable>
  );
}

const DetailItem = ({ label, value, icon, color }) => (
  <View style={styles.detailItem}>
    <View style={[styles.detailIcon, { backgroundColor: color + "10" }]}>
      <Ionicons name={icon} size={16} color={color} />
    </View>
    <View style={styles.detailText}>
      <Text style={styles.detailLabelText}>{label}</Text>
      <Text style={styles.detailValueText}>{value}</Text>
    </View>
  </View>
);

const styles = themedStyles(() => StyleSheet.create({
  container: {
    marginTop: 16,
    ...T.shadows.md,
  },
  card: {
    borderRadius: T.radiusLg,
    borderWidth: 1,
    borderColor: T.border,
    padding: 16,
    overflow: "hidden",
  },
  header: {
    flexDirection: "row-reverse",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 20,
  },
  headerRight: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 12,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: T.accentLight,
    justifyContent: "center",
    alignItems: "center",
  },
  headerTitle: {
    color: T.text,
    fontSize: 14,
    fontWeight: "800",
    textAlign: "right",
  },
  headerSubtitle: {
    color: T.textMuted,
    fontSize: 11,
    fontWeight: "600",
    textAlign: "right",
  },
  headerActions: {
    flexDirection: "row-reverse",
    gap: 8,
  },
  actionBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: T.tint,
    justifyContent: "center",
    alignItems: "center",
  },
  deleteBtn: {
    backgroundColor: "rgba(217, 83, 79, 0.05)",
  },
  mainInfo: {
    flexDirection: "row-reverse",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: T.tint,
    padding: 14,
    borderRadius: T.radiusMd,
    marginBottom: 16,
  },
  timeBox: {
    alignItems: "center",
  },
  timeLabel: {
    color: T.textSecondary,
    fontSize: 10,
    fontWeight: "700",
    marginBottom: 2,
  },
  timeValue: {
    color: T.accent,
    fontSize: 22,
    fontWeight: "900",
    letterSpacing: -1,
  },
  verticalDivider: {
    width: 1,
    height: 30,
    backgroundColor: T.tintStrong,
  },
  timeRangeBox: {
    flex: 1,
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  timeBit: {
    alignItems: "center",
  },
  bitValue: {
    color: T.text,
    fontSize: 16,
    fontWeight: "800",
  },
  bitLabel: {
    color: T.textMuted,
    fontSize: 9,
    fontWeight: "600",
  },
  colorTag: {
    flexDirection: "row-reverse",
    alignItems: "center",
    alignSelf: "flex-end",
    gap: 6,
    marginTop: -6,
    marginBottom: 14,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: T.inputBg,
  },
  colorTagDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  colorTagText: {
    fontSize: 12,
    fontWeight: "600",
    color: T.text,
  },
  detailsGrid: {
    flexDirection: "row-reverse",
    justifyContent: "space-between",
    marginBottom: 16,
    gap: 8,
  },
  detailItem: {
    flex: 1,
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 8,
    backgroundColor: T.glassBg,
    padding: 8,
    borderRadius: T.radiusSm,
    borderWidth: 1,
    borderColor: T.tint,
  },
  detailIcon: {
    width: 28,
    height: 28,
    borderRadius: 8,
    justifyContent: "center",
    alignItems: "center",
  },
  detailLabelText: {
    color: T.textMuted,
    fontSize: 9,
    fontWeight: "600",
    textAlign: "right",
  },
  detailValueText: {
    color: T.text,
    fontSize: 12,
    fontWeight: "700",
    textAlign: "right",
  },
  overtimeSection: {
    marginTop: 8,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: T.tintStrong,
  },
  sectionTitle: {
    color: T.textSecondary,
    fontSize: 11,
    fontWeight: "700",
    marginBottom: 8,
    textAlign: "right",
  },
  otRow: {
    flexDirection: "row-reverse",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
    paddingHorizontal: 4,
  },
  otHours: {
    color: T.text,
    fontSize: 12,
    fontWeight: "600",
  },
  otLabel: {
    color: T.textMuted,
    fontSize: 11,
    flex: 1,
    textAlign: "right",
    paddingRight: 8,
  },
  otValue: {
    color: T.accent,
    fontSize: 13,
    fontWeight: "700",
  },
  notesSection: {
    marginTop: 12,
    padding: 10,
    backgroundColor: T.tint,
    borderRadius: T.radiusSm,
  },
  notesLabel: {
    color: T.textSecondary,
    fontSize: 10,
    fontWeight: "700",
    marginBottom: 2,
    textAlign: "right",
  },
  notesText: {
    color: T.text,
    fontSize: 12,
    textAlign: "right",
    fontStyle: "italic",
  },
  swipeActionWrap: {
    flexDirection: "row",
  },
  swipeDelete: {
    backgroundColor: T.red,
    width: 80,
    justifyContent: "center",
    alignItems: "center",
    borderRadius: T.radiusLg,
    marginTop: 16,
  },
  swipeEdit: {
    backgroundColor: T.accent,
    width: 80,
    justifyContent: "center",
    alignItems: "center",
    borderRadius: T.radiusLg,
    marginTop: 16,
  },
  swipeText: {
    color: "#fff",
    fontSize: 11,
    marginTop: 4,
    fontWeight: "700",
  },
}));
