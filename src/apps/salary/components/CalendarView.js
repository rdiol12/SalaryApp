import React, { useState } from "react";
import {
  View,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Platform,
} from "react-native";
import Text from "../../../shared/i18n/Text";
import { Calendar } from "react-native-calendars";
import MonthYearPicker from "./MonthYearPicker.js";
import { PanGestureHandler, State } from "react-native-gesture-handler";
import GlassSurface from "../../../shared/components/GlassSurface.js";
import Animated, { FadeInDown } from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { darkTheme as T, themedStyles, getThemeName } from "../../../shared/theme.js";
import { formatDateLocal } from "../utils/shiftFilters.js";
import { isDateInSalaryMonth } from "../utils/salaryCycle.js";
import { getOvertimeTiers, getTypeColor } from "../utils/overtimeUtils.js";
import {
  getShiftCustomColor,
  getShiftColorPresets,
} from "../utils/shiftColors.js";
import WeekSummaryCard from "./calendar/WeekSummaryCard.js";
import ShiftDetailCard from "./calendar/ShiftDetailCard.js";
import { orderSections } from "../../../bayit/engine/sections.js";
import { t as tr } from "../../../shared/i18n";

/** The calendar screen's cards, in their default order. */
export const CALENDAR_SECTIONS = [
  { id: "calendar", label: "לוח החודש" },
  { id: "legend", label: "מקרא צבעים" },
  { id: "shiftDetail", label: "פרטי המשמרת שנבחרה" },
  { id: "week", label: "סיכום שבועי" },
];
const SECTION_IDS = CALENDAR_SECTIONS.map((s) => s.id);

const MONTHS_HEB = [
  "ינואר","פברואר","מרץ","אפריל","מאי","יוני",
  "יולי","אוגוסט","ספטמבר","אוקטובר","נובמבר","דצמבר",
];

export default function CalendarView({
  shifts,
  config,
  selectedDate,
  displayDate,
  onMonthChange,
  onDayPress,
  calculateEarned,
  onDeleteShift,
  monthPanRef,
  sections,
}) {
  const [showMonthPicker, setShowMonthPicker] = useState(false);
  // Highlight the days of the salary month being viewed (with an
  // end-of-month cycle: every day of the calendar month).
  const viewed = displayDate ? new Date(displayDate) : new Date();
  const isDateInSalaryCycle = (dateStr) =>
    isDateInSalaryMonth(config, dateStr, viewed.getMonth(), viewed.getFullYear());

  const handlePan = ({ nativeEvent }) => {
    if (!onMonthChange || nativeEvent.state !== State.END) return;
    if (Math.abs(nativeEvent.translationX) < 100) return;
    const base = displayDate ? new Date(displayDate) : new Date();
    const next = new Date(base);
    next.setMonth(base.getMonth() + (nativeEvent.translationX < 0 ? 1 : -1));
    try {
      Haptics.selectionAsync();
    } catch (e) {}
    onMonthChange(next);
  };

  const renderHeader = (date) => {
    const d = date ? new Date(date) : (displayDate ? new Date(displayDate) : new Date());
    const month = d.getMonth();
    const year = d.getFullYear();
    return (
      <TouchableOpacity
        onPress={() => {
          try { Haptics.selectionAsync(); } catch (e) {}
          setShowMonthPicker(true);
        }}
        activeOpacity={0.7}
        style={styles.calendarHeader}
      >
        <Text style={styles.calendarHeaderMonth}>{tr(MONTHS_HEB[month])} {year}</Text>
        <Text style={styles.calendarHeaderHint}>{tr("לחץ לבחירת חודש")}</Text>
      </TouchableOpacity>
    );
  };

  const renderDay = ({ date, state }) => {
    const dateStr = date.dateString;
    const shift = shifts[dateStr];
    const isSelected = selectedDate === dateStr;
    const isToday = dateStr === formatDateLocal(new Date());
    const isDisabled = state === "disabled";
    const inCycle = isDateInSalaryCycle(dateStr);
    const customColor = shift ? getShiftCustomColor(shift) : null;
    const dayColor = isDisabled
      ? T.textPlaceholder
      : isSelected || customColor
        ? "#fff"
        : T.text;
    const hasOvertime =
      shift && shift.type === "עבודה"
        ? getOvertimeTiers(config).some(
            (t) =>
              Number(t.multiplier || 1) > 1 &&
              Number(shift.totalHours || 0) > Number(t.from || 0),
          )
        : false;
    // A day with the user's own color is filled with it, so it needs no dot.
    const dotColor =
      shift && !customColor
        ? hasOvertime
          ? T.orange
          : getTypeColor(shift.type, T)
        : "transparent";
    const hours = shift ? Number(shift.totalHours || 0).toFixed(1) : "";

    return (
      <TouchableOpacity
        style={styles.dayWrapper}
        onPress={() => {
          try {
            Haptics.selectionAsync();
          } catch (e) {}
          onDayPress(dateStr);
        }}
        disabled={isDisabled}
        activeOpacity={0.7}
      >
        <View
          style={[
            styles.dayCircle,
            inCycle && styles.dayCycle,
            isToday && styles.dayToday,
            isSelected && styles.daySelected,
            isDisabled && styles.dayDisabled,
            customColor && {
              backgroundColor: customColor,
              borderColor: customColor,
            },
            customColor && isSelected && styles.daySelectedCustom,
          ]}
        >
          <Text style={[styles.dayText, { color: dayColor }]}>{date.day}</Text>
        </View>
        <View style={[styles.dayDot, { backgroundColor: dotColor }]} />
        {shift ? (
          <Text style={styles.dayHours}>{hours}</Text>
        ) : (
          <View style={styles.dayHoursSpace} />
        )}
      </TouchableOpacity>
    );
  };

  // The user's own colors, with the meaning they gave them.
  const customLegend = getShiftColorPresets(config).filter((p) => p.label);

  const insets = useSafeAreaInsets();
  const bottomPad = (Platform.OS === "ios" ? insets.bottom || 20 : 20) + 68;

  const shift = selectedDate ? shifts[selectedDate] : null;
  const earned = shift ? Math.round(calculateEarned(selectedDate, shift)) : 0;

  // Each card is a section the UI engine can reorder or hide
  // (sections prop: { order, hidden }).
  const sectionViews = {
    calendar: (
      <PanGestureHandler
        ref={monthPanRef}
        onHandlerStateChange={handlePan}
        activeOffsetX={[-40, 40]}
        failOffsetY={[-40, 40]}
      >
        <Animated.View entering={FadeInDown.duration(180)} style={styles.card}>
          <Calendar
            // The calendar keeps its theme from the first draw: remount it on a
            // new month and on a light/dark switch.
            key={`${getThemeName()}-${displayDate ? formatDateLocal(new Date(displayDate.getFullYear(), displayDate.getMonth(), 1)) : "default"}`}
            current={displayDate ? formatDateLocal(displayDate) : undefined}
            enableSwipeMonths={false}
            dayComponent={renderDay}
            renderHeader={renderHeader}
            theme={{
              calendarBackground: T.cardBg,
              dayTextColor: T.text,
              monthTextColor: T.text,
              todayTextColor: T.accent,
              textDisabledColor: T.textPlaceholder,
              arrowColor: T.accent,
              textDayFontSize: 15,
              textMonthFontSize: 16,
              textMonthFontWeight: "700",
              textDayHeaderFontSize: 12,
              textDayHeaderFontColor: T.textSecondary,
              selectedDayBackgroundColor: T.accent,
              selectedDayTextColor: "#fff",
              // Less empty space between the weeks (the library default is 7).
              "stylesheet.calendar.main": {
                week: {
                  marginVertical: 1,
                  flexDirection: "row",
                  justifyContent: "space-around",
                },
              },
            }}
            onMonthChange={(month) => {
              if (!onMonthChange) return;
              const next = new Date(month.year, month.month - 1, 1);
              onMonthChange(next);
            }}
          />
        </Animated.View>
      </PanGestureHandler>
    ),
    legend: (
      <View style={styles.legend}>
        <LegendItem color={T.orange} label={tr("נוספות")} />
        <LegendItem color={T.purple} label={tr("שבת")} />
        <LegendItem color={T.green} label={tr("חופש")} />
        <LegendItem color={T.red} label={tr("מחלה")} />
        {customLegend.map((p) => (
          <LegendItem key={p.color} color={p.color} label={p.label} />
        ))}
      </View>
    ),
    shiftDetail: (
      <ShiftDetailCard
        shift={shift}
        selectedDate={selectedDate}
        config={config}
        earned={earned}
        onDayPress={onDayPress}
        onDeleteShift={onDeleteShift}
      />
    ),
    week: (
      <WeekSummaryCard
        selectedDate={selectedDate}
        shifts={shifts}
        config={config}
        calculateEarned={calculateEarned}
      />
    ),
  };

  return (
    <ScrollView
      style={styles.container}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPad }]}
    >
      {orderSections(SECTION_IDS, sections).map((id) => (
        <React.Fragment key={id}>{sectionViews[id]}</React.Fragment>
      ))}

      <MonthYearPicker
        visible={showMonthPicker}
        value={displayDate || new Date()}
        onSelect={(selected) => {
          const d = new Date(selected.getFullYear(), selected.getMonth(), 1);
          if (onMonthChange) onMonthChange(d);
        }}
        onClose={() => setShowMonthPicker(false)}
      />
    </ScrollView>
  );
}

const LegendItem = ({ color, label }) => (
  <GlassSurface style={styles.legendItem}>
    <View
      style={[
        styles.dot,
        {
          backgroundColor: color,
          shadowColor: color,
          shadowOpacity: 0.5,
          shadowRadius: 4,
        },
      ]}
    />
    <Text style={styles.legendText}>{label}</Text>
  </GlassSurface>
);

const styles = themedStyles(() => StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    marginTop: 8,
    paddingHorizontal: 12,
    paddingBottom: 40,
  },
  card: {
    backgroundColor: T.cardBg,
    borderRadius: T.radiusMd,
    borderWidth: 1,
    borderColor: T.border,
    overflow: "hidden",
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  legend: {
    flexDirection: "row-reverse",
    flexWrap: "wrap",
    justifyContent: "center",
    marginTop: 12,
    gap: 16,
    rowGap: 8,
  },
  legendItem: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 6,
    backgroundColor: T.glassBg,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: T.glassBorder,
    overflow: "hidden",
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    color: T.textSecondary,
    fontSize: 12,
    fontWeight: "500",
  },
  dayWrapper: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 2,
  },
  dayCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  dayCycle: {
    borderWidth: 1,
    borderColor: T.accentLight,
  },
  dayToday: {
    borderWidth: 1,
    borderColor: T.accent,
  },
  daySelected: {
    backgroundColor: T.accent,
  },
  dayDisabled: {
    opacity: 0.5,
  },
  dayText: {
    fontSize: 13,
    fontWeight: "600",
  },
  dayDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginTop: 2,
  },
  daySelectedCustom: {
    borderWidth: 2.5,
    borderColor: T.text,
  },
  dayHours: {
    fontSize: 9,
    color: T.textMuted,
    marginTop: 1,
  },
  dayHoursSpace: {
    height: 11,
  },
  calendarHeader: {
    alignItems: "center",
    paddingVertical: 8,
  },
  calendarHeaderMonth: {
    fontSize: 17,
    fontWeight: "800",
    color: T.text,
    letterSpacing: -0.3,
  },
  calendarHeaderHint: {
    fontSize: 10,
    color: T.accent,
    fontWeight: "600",
    marginTop: 2,
  },
}));
