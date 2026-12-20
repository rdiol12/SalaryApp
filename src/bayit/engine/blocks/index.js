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
import { View, TouchableOpacity } from "react-native";
import Text from "../../../shared/i18n/Text";
import { registerBlock } from "../registry.js";
import { darkTheme as T, flip } from "../../../shared/theme.js";
import { formatDateLocal, parseDateLocal } from "../../../apps/salary/utils/shiftFilters.js";
import { isGlobalWorker, getStandardMonthlyHours } from "../../../apps/salary/utils/employment.js";
import CalendarView, { CALENDAR_SECTIONS } from "../../../apps/salary/components/CalendarView.js";
import ListView from "../../../apps/salary/components/ListView.js";
import AdvancedStats, { MONTHLY_SECTIONS } from "../../../apps/salary/components/AdvancedStats.js";
import YearlyStats, { YEARLY_SECTIONS } from "../../../apps/salary/components/YearlyStats.js";
import MonthNavigator from "../../../apps/salary/components/MonthNavigator.js";
import { SandboxListScreen, SandboxCalendarScreen, SandboxMonthlyScreen, SandboxYearlyScreen, usesSandboxScreen } from "../../../apps/salary/sandbox/SandboxScreens.js";
import { newBlockId } from "./basic.js";
import "./script.js";
import "./chart.js";
import "./media.js";
import "./rule.js";
import "./reactApp.js";
import { t } from "../../../shared/i18n";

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
// Each child gets an equal share of the width.
function RowBlock({ children, ...props }) {
  return (
    <View style={[flip({ flexDirection: "row-reverse", gap: 12 }), boxStyle(props)]}>
      {React.Children.map(children, (child) => (child ? <View style={{ flex: 1 }}>{child}</View> : null))}
    </View>
  );
}

function SpacerBlock({ size = 12 }) {
  return <View style={{ height: size, width: size }} />;
}

const TEXT_SIZES = { small: 13, normal: 15, big: 20, title: 26 };

function TextBlock({ text = "", size = 15, weight = "400", bold = false, secondary = false, onPress }) {
  const label = (
    <Text
      style={flip({
        color: secondary ? T.textSecondary : T.text,
        fontSize: TEXT_SIZES[size] || Number(size) || 15,
        fontWeight: bold ? "700" : String(weight),
        textAlign: "right",
      })}
    >
      {text === undefined || text === null ? "" : String(text)}
    </Text>
  );
  return onPress ? <TouchableOpacity onPress={onPress}>{label}</TouchableOpacity> : label;
}

registerBlock("stack", { component: StackBlock, container: true, group: "layout", label: "עמודה", hiddenFromPalette: true });
registerBlock("row", {
  component: RowBlock,
  container: true,
  group: "layout",
  label: "שורה (זה לצד זה)",
  create: () => ({ id: newBlockId(), type: "row", children: [] }),
});
registerBlock("spacer", {
  component: SpacerBlock,
  group: "layout",
  label: "רווח",
  fields: [{ key: "size", label: "גודל", type: "number" }],
  create: () => ({ id: newBlockId(), type: "spacer", props: { size: 16 } }),
});
registerBlock("text", {
  component: TextBlock,
  group: "basic",
  label: "טקסט",
  describe: (b) => t("טקסט · {0}", String(b.props?.text || "").slice(0, 24)),
  fields: [
    { key: "text", label: "טקסט", type: "text" },
    {
      key: "size",
      label: "גודל",
      type: "select",
      options: [
        { value: "small", label: "קטן" },
        { value: "normal", label: "רגיל" },
        { value: "big", label: "גדול" },
        { value: "title", label: "כותרת" },
      ],
    },
    { key: "bold", label: "מודגש", type: "boolean" },
    { key: "secondary", label: "אפור", type: "boolean" },
  ],
  create: () => ({ id: newBlockId(), type: "text", props: { text: t("טקסט חדש"), size: "normal" } }),
});

// ---------- Screen blocks (the app's existing screens) ----------

function CalendarBlock({ engine, sections }) {
  const a = engine.app;
  const onMonthChange = (nextDate) => {
    a.setDisplayDate(nextDate);
    const first = new Date(nextDate.getFullYear(), nextDate.getMonth(), 1);
    a.setSelectedDate(formatDateLocal(first));
    a.setLastTappedDate(null);
  };
  const onDayPress = (dateString) => {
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
  };
  if (usesSandboxScreen(a.config, "calendar")) {
    return (
      <SandboxCalendarScreen
        engine={engine}
        sections={sections}
        onMonthChange={onMonthChange}
        onDayPress={onDayPress}
      />
    );
  }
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
      onMonthChange={onMonthChange}
      onDayPress={onDayPress}
    />
  );
}

function ShiftListBlock({ engine }) {
  const a = engine.app;
  const globalWorker = isGlobalWorker(a.config);
  if (usesSandboxScreen(a.config, "list")) {
    return (
      <SandboxListScreen
        engine={engine}
        shifts={engine.data.month.shifts}
        hoursOnly={globalWorker}
        jobName={a.config.hasMultipleJobs ? a.config.jobName : null}
        standardHours={globalWorker ? getStandardMonthlyHours(a.config) : null}
      />
    );
  }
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
  if (usesSandboxScreen(a.config, "stats")) {
    return <SandboxMonthlyScreen engine={engine} sections={sections} />;
  }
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
  if (usesSandboxScreen(a.config, "yearly")) {
    return <SandboxYearlyScreen engine={engine} sections={sections} />;
  }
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

registerBlock("calendar", { component: CalendarBlock, group: "screen", hiddenFromPalette: true, label: "לוח שנה", sections: CALENDAR_SECTIONS });
registerBlock("shiftList", { component: ShiftListBlock, group: "screen", hiddenFromPalette: true, label: "רשימת משמרות" });
registerBlock("monthlyStats", { component: MonthlyStatsBlock, group: "screen", hiddenFromPalette: true, label: "סיכום חודשי", sections: MONTHLY_SECTIONS });
registerBlock("yearlyStats", { component: YearlyStatsBlock, group: "screen", hiddenFromPalette: true, label: "סיכום שנתי", sections: YEARLY_SECTIONS });
registerBlock("monthNavigator", {
  component: MonthNavigatorBlock,
  group: "screen",
  label: "בחירת חודש",
  create: () => ({ id: newBlockId(), type: "monthNavigator" }),
});
