/**
 * The built-in block types. Importing this file registers them.
 *
 * Screen blocks with several cards list them as `sections`; their
 * `sections` prop ({ order, hidden }) reorders or hides the cards.
 *
 * Screen blocks wrap the app's existing screens and read what they need
 * from `engine.app` (state and handlers App.js provides), so they draw
 * exactly what the fixed screens drew before the engine.
 */
import React from "react";
import { View, Text, TouchableOpacity } from "react-native";
import { registerBlock } from "../registry.js";
import { darkTheme as T } from "../../constants/theme.js";
import { formatDateLocal, parseDateLocal } from "../../utils/shiftFilters.js";
import { isGlobalWorker, getStandardMonthlyHours } from "../../utils/employment.js";
import CalendarView, { CALENDAR_SECTIONS } from "../../components/CalendarView.js";
import ListView from "../../components/ListView.js";
import AdvancedStats, { MONTHLY_SECTIONS } from "../../components/AdvancedStats.js";
import YearlyStats, { YEARLY_SECTIONS } from "../../components/YearlyStats.js";
import MonthNavigator from "../../components/MonthNavigator.js";

// ---------- Layout blocks ----------

const boxStyle = ({ flex, gap, padding, paddingHorizontal, paddingVertical, align, justify }) => ({
  ...(flex !== undefined && { flex }),
  ...(gap !== undefined && { gap }),
  ...(padding !== undefined && { padding }),
  ...(paddingHorizontal !== undefined && { paddingHorizontal }),
  ...(paddingVertical !== undefined && { paddingVertical }),
  ...(align && { alignItems: align }),
  ...(justify && { justifyContent: justify }),
});

function StackBlock({ children, ...props }) {
  return <View style={boxStyle(props)}>{children}</View>;
}

// Rows run right to left, like the rest of the Hebrew UI.
function RowBlock({ children, ...props }) {
  return <View style={[{ flexDirection: "row-reverse" }, boxStyle(props)]}>{children}</View>;
}

function SpacerBlock({ size = 12 }) {
  return <View style={{ height: size, width: size }} />;
}

function TextBlock({ text = "", size = 15, weight = "400", secondary = false, onPress }) {
  const label = (
    <Text
      style={{
        color: secondary ? T.textSecondary : T.text,
        fontSize: size,
        fontWeight: String(weight),
        textAlign: "right",
      }}
    >
      {text === undefined || text === null ? "" : String(text)}
    </Text>
  );
  return onPress ? <TouchableOpacity onPress={onPress}>{label}</TouchableOpacity> : label;
}

registerBlock("stack", { component: StackBlock, container: true, group: "layout", label: "עמודה" });
registerBlock("row", { component: RowBlock, container: true, group: "layout", label: "שורה" });
registerBlock("spacer", { component: SpacerBlock, group: "layout", label: "רווח" });
registerBlock("text", { component: TextBlock, group: "basic", label: "טקסט" });

// ---------- Screen blocks (the app's existing screens) ----------

function CalendarBlock({ engine, sections }) {
  const a = engine.app;
  return (
    <CalendarView
      monthPanRef={a.calendarMonthPanRef}
      sections={sections}
      shifts={a.shifts}
      config={a.config}
      selectedDate={a.selectedDate}
      displayDate={a.displayDate}
      calculateEarned={a.calculateEarned}
      onDeleteShift={a.handleDeleteShift}
      onMonthChange={(nextDate) => {
        a.setDisplayDate(nextDate);
        const first = new Date(nextDate.getFullYear(), nextDate.getMonth(), 1);
        a.setSelectedDate(formatDateLocal(first));
        a.setLastTappedDate(null);
      }}
      onDayPress={(dateString) => {
        a.setSelectedDate(dateString);
        a.setDisplayDate(parseDateLocal(dateString));
        if (a.shifts[dateString]) {
          if (a.lastTappedDate === dateString) {
            a.openEditModal(dateString, a.shifts[dateString]);
          } else {
            a.setLastTappedDate(dateString);
          }
        } else {
          a.openAddModal(dateString);
        }
      }}
    />
  );
}

function ShiftListBlock({ engine }) {
  const a = engine.app;
  const globalWorker = isGlobalWorker(a.config);
  return (
    <ListView
      monthlyShifts={engine.data.month.shifts}
      onDelete={a.handleDeleteShift}
      onShiftPress={a.openEditModal}
      hoursOnly={globalWorker}
      jobName={a.config.hasMultipleJobs ? a.config.jobName : null}
      standardHours={globalWorker ? getStandardMonthlyHours(a.config) : null}
    />
  );
}

function MonthlyStatsBlock({ engine, sections }) {
  const a = engine.app;
  return (
    <AdvancedStats
      monthlyShifts={engine.data.month.shifts}
      shifts={a.shifts}
      config={a.config}
      fullConfig={a.fullConfig}
      shiftsByJob={a.shiftsByJob}
      displayDate={a.displayDate}
      calculateEarned={a.calculateEarned}
      onOpenPayslip={() => engine.runAction("openPayslip")}
      allJobs={a.allJobsView}
      sections={sections}
    />
  );
}

function YearlyStatsBlock({ engine, sections }) {
  const a = engine.app;
  return (
    <YearlyStats
      shifts={a.shifts}
      config={a.config}
      fullConfig={a.fullConfig}
      shiftsByJob={a.shiftsByJob}
      calculateEarned={a.calculateEarned}
      sections={sections}
    />
  );
}

function MonthNavigatorBlock({ engine }) {
  const a = engine.app;
  return <MonthNavigator displayDate={a.displayDate} onChangeMonth={a.setDisplayDate} />;
}

registerBlock("calendar", { component: CalendarBlock, group: "screen", label: "לוח שנה", sections: CALENDAR_SECTIONS });
registerBlock("shiftList", { component: ShiftListBlock, group: "screen", label: "רשימת משמרות" });
registerBlock("monthlyStats", { component: MonthlyStatsBlock, group: "screen", label: "סיכום חודשי", sections: MONTHLY_SECTIONS });
registerBlock("yearlyStats", { component: YearlyStatsBlock, group: "screen", label: "סיכום שנתי", sections: YEARLY_SECTIONS });
registerBlock("monthNavigator", { component: MonthNavigatorBlock, group: "screen", label: "בחירת חודש" });
