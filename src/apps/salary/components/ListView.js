import React from "react";
import {
  View,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Alert,
  Platform,
} from "react-native";
import Text from "../../../shared/i18n/Text";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  FadeInDown,
  interpolate,
  Extrapolation,
  useAnimatedStyle,
} from "react-native-reanimated";
import Swipeable from "react-native-gesture-handler/ReanimatedSwipeable";
import Ionicons from "../../../shared/i18n/Ionicons";
import { darkTheme as T, themedStyles, getThemeName } from "../../../shared/theme.js";
import { getShiftCustomColor } from "../utils/shiftColors.js";
import { parseDateLocal } from "../utils/shiftFilters.js";
import { t } from "../../../shared/i18n";
import { sumContractHours } from "../utils/workHours.js";

/** Delete button behind a row; slides in with the swipe. */
function DeleteAction({ dragX, onPress }) {
  const style = useAnimatedStyle(() => ({
    transform: [
      {
        translateX: interpolate(
          dragX.value,
          [-100, 0],
          [0, 100],
          Extrapolation.CLAMP,
        ),
      },
    ],
  }));
  return (
    <TouchableOpacity style={styles.deleteButton} onPress={onPress}>
      <Animated.View style={[styles.deleteInner, style]}>
        <Ionicons name="trash-outline" size={20} color="#fff" />
        <Text style={styles.deleteText}>{t("מחיקה")}</Text>
      </Animated.View>
    </TouchableOpacity>
  );
}

const TYPE_STYLES = {
  get עבודה() { return { color: T.accent, strip: T.accent }; },
  get שבת() { return { color: T.orange, strip: T.orange }; },
  get מחלה() { return { color: T.red, strip: T.red }; },
  get חופש() { return { color: T.green, strip: T.green }; },
};

export default function ListView({
  monthlyShifts,
  onDelete,
  onShiftPress,
  hoursOnly = false,
  standardHours,
  jobName,
}) {
  // Global (monthly salary) job: pay does not depend on the day, so only
  // hours are shown, with the month total against the standard hours.
  // Vacation and sick days count toward the contract as work days.
  const monthHours = sumContractHours(monthlyShifts);
  const insets = useSafeAreaInsets();
  const bottomPad = (Platform.OS === "ios" ? insets.bottom || 20 : 20) + 68;
  const renderRightActions = (progress, dragX, date) => (
    <DeleteAction
      dragX={dragX}
      onPress={() => {
        Alert.alert(t("מחיקה"), t("האם למחוק משמרת זו?"), [
          { text: t("ביטול"), style: "cancel" },
          {
            text: t("מחק"),
            style: "destructive",
            onPress: () => onDelete(date),
          },
        ]);
      }}
    />
  );

  const formatDate = (dateStr) => {
    const parts = (dateStr || "").split("-");
    if (parts.length < 3) return "--";
    return `${parts[2]}.${parts[1]}`;
  };

  const getDayName = (dateStr) => {
    const days = [t("ראשון"), t("שני"), t("שלישי"), t("רביעי"), t("חמישי"), t("שישי"), t("שבת")];
    return days[parseDateLocal(dateStr).getDay()];
  };

  const renderItem = ({ item, index }) => {
    const typeStyle = TYPE_STYLES[item.type] || TYPE_STYLES["עבודה"];
    const start = item.startTime || "--:--";
    const end = item.endTime || "--:--";
    const hours = item.totalHours || "0.00";
    const earned = item.earned
      ? `₪${Math.round(Number(item.earned)).toLocaleString()}`
      : "-";

    return (
      <Swipeable
        renderRightActions={(p, d) => renderRightActions(p, d, item.date)}
        rightThreshold={40}
      >
        <Animated.View entering={FadeInDown.delay(index * 40).duration(180)}>
          <TouchableOpacity
            style={styles.rowCard}
            onPress={() => onShiftPress(item.date, item)}
            activeOpacity={0.7}
          >
            <View
              style={[
                styles.typeStrip,
                { backgroundColor: getShiftCustomColor(item) || typeStyle.strip },
              ]}
            />

            <View style={styles.cellDate}>
              <Text style={styles.dateText}>{formatDate(item.date)}</Text>
              <Text style={styles.dayName}>{getDayName(item.date)}</Text>
            </View>

            <View style={styles.cell}>
              <Text style={styles.cellValue}>{start}</Text>
              <Text style={styles.cellLabel}>{t("התחלה")}</Text>
            </View>

            <View style={styles.cell}>
              <Text style={styles.cellValue}>{end}</Text>
              <Text style={styles.cellLabel}>{t("סיום")}</Text>
            </View>

            <View style={styles.cell}>
              <Text style={styles.cellValue}>{hours}</Text>
              <Text style={styles.cellLabel}>{t("שעות")}</Text>
            </View>

            {!hoursOnly && (
              <View style={styles.cell}>
                <Text style={[styles.cellValue, { color: T.accent }]}>
                  {earned}
                </Text>
                <Text style={styles.cellLabel}>{t("שכר")}</Text>
              </View>
            )}
          </TouchableOpacity>
        </Animated.View>
      </Swipeable>
    );
  };

  return (
    <View style={styles.container}>
      {monthlyShifts.length > 0 ? (
        <FlatList
          data={monthlyShifts}
          // Rows redraw when the light/dark palette changes.
          extraData={getThemeName()}
          keyExtractor={(item) => item.date}
          renderItem={renderItem}
          contentContainerStyle={[styles.listContent, { paddingBottom: bottomPad }]}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={() => (
            <>
            {jobName ? (
              <Text style={styles.jobTitle}>{t("משמרות ב")}{jobName}</Text>
            ) : null}
            {hoursOnly && (
              <View style={styles.hoursSummary}>
                <Text style={styles.hoursSummaryValue}>
                  {monthHours.toFixed(1)}
                  {standardHours ? ` / ${standardHours}` : ""}
                </Text>
                <Text style={styles.hoursSummaryLabel}>
                  {t("שעות החודש")}{standardHours ? t(" (מתוך שעות תקן)") : ""}
                </Text>
              </View>
            )}
            <View style={styles.headerRow}>
              <Text style={[styles.headerCell, styles.headerDate]}>{t("יום")}</Text>
              <Text style={styles.headerCell}>{t("התחלה")}</Text>
              <Text style={styles.headerCell}>{t("סיום")}</Text>
              <Text style={styles.headerCell}>{t("שעות")}</Text>
              {!hoursOnly && <Text style={styles.headerCell}>{t("שכר")}</Text>}
            </View>
            </>
          )}
        />
      ) : (
        <View style={styles.empty}>
          <Ionicons
            name="calendar-outline"
            size={48}
            color={T.textPlaceholder}
          />
          <Text style={styles.emptyTitle}>{t("אין משמרות להצגה")}</Text>
          <Text style={styles.emptySubtext}>
            {t("הוסף משמרת מלוח השנה או מכפתור הפלוס")}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: T.bg,
  },
  listContent: {
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 20,
  },
  jobTitle: {
    color: T.text,
    fontSize: 14,
    fontWeight: "800",
    textAlign: "right",
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  hoursSummary: {
    flexDirection: "row-reverse",
    alignItems: "baseline",
    justifyContent: "space-between",
    backgroundColor: T.accentLight,
    borderRadius: T.radiusMd,
    paddingVertical: 10,
    paddingHorizontal: 14,
    marginBottom: 8,
  },
  hoursSummaryValue: { color: T.accentDark, fontSize: 18, fontWeight: "800" },
  hoursSummaryLabel: { color: T.accentDark, fontSize: 12, fontWeight: "600" },
  headerRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    backgroundColor: T.cardBg,
    borderRadius: T.radiusMd,
    borderWidth: 1,
    borderColor: T.border,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 8,
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  headerCell: {
    flex: 1,
    textAlign: "center",
    color: T.textSecondary,
    fontSize: 12,
    fontWeight: "600",
  },
  headerDate: {
    textAlign: "right",
    paddingRight: 14,
  },
  rowCard: {
    flexDirection: "row-reverse",
    alignItems: "center",
    backgroundColor: T.cardBg,
    borderRadius: T.radiusMd,
    borderWidth: 1,
    borderColor: T.border,
    marginBottom: 10,
    overflow: "hidden",
    ...T.shadows.sm,
  },
  typeStrip: {
    width: 5,
    height: "100%",
    opacity: 0.85,
  },
  cellDate: {
    flex: 1.2,
    alignItems: "flex-end",
    paddingVertical: 10,
    paddingRight: 14,
  },
  cell: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 10,
  },
  dateText: {
    color: T.text,
    fontSize: 15,
    fontWeight: "700",
  },
  dayName: {
    color: T.textSecondary,
    fontSize: 11,
    marginTop: 2,
  },
  cellValue: {
    color: T.text,
    fontSize: 14,
    fontWeight: "600",
  },
  cellLabel: {
    color: T.textSecondary,
    fontSize: 10,
    marginTop: 2,
  },
  deleteButton: {
    backgroundColor: T.red,
    justifyContent: "center",
    alignItems: "center",
    width: 90,
    borderRadius: T.radiusMd,
    marginBottom: 8,
    marginLeft: 8,
  },
  deleteInner: {
    alignItems: "center",
    gap: 4,
  },
  deleteText: {
    color: "#fff",
    fontWeight: "600",
    fontSize: 12,
  },
  empty: {
    flex: 1,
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
    textAlign: "center",
    paddingHorizontal: 16,
  },
}));
