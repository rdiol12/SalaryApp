/**
 * The salary screens that already run in the sandbox (plan phase 4). Each
 * one is turned on by its switch in Settings ← תצוגה ← "מסכים חדשים"
 * (config.sandboxScreens), and the old screen stays as it was until the
 * new ones become the default.
 */
import React, { useMemo, useState } from "react";
import { Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ReactAppBlock } from "../../../bayit/engine/blocks/reactApp.js";
import { SALARY_SCREENS } from "./screens.generated.js";
import { listScreenData, calendarScreenData } from "./screenData.js";
import MonthYearPicker from "../components/MonthYearPicker.js";
import { CALENDAR_SECTIONS } from "../components/CalendarView.js";

/** The screens that have a sandbox version, in the order they were moved. */
export const SANDBOX_SCREENS = [
  { key: "list", label: "רשימת משמרות" },
  { key: "calendar", label: "לוח שנה" },
];

/** Whether the user turned on the sandbox version of this screen. */
export const usesSandboxScreen = (config, key) => config?.sandboxScreens?.[key] === true;

const useBottomPad = () => {
  const insets = useSafeAreaInsets();
  return (Platform.OS === "ios" ? insets.bottom || 20 : 20) + 68;
};

export function SandboxListScreen({ engine, shifts, hoursOnly, standardHours, jobName }) {
  const bottomPad = useBottomPad();
  const screen = listScreenData({ shifts, hoursOnly, standardHours, jobName, bottomPad });
  return <ReactAppBlock code={SALARY_SCREENS.list} height={0} engine={engine} data={{ screen }} builtIn />;
}

/**
 * The calendar. Its month swipe is the screen's own ("month"), so the tab
 * swipe behind it waits for it, as it did for the old calendar; the month
 * picker is the main app's.
 */
export function SandboxCalendarScreen({ engine, sections, onMonthChange, onDayPress }) {
  const a = engine.app;
  const bottomPad = useBottomPad();
  const [picking, setPicking] = useState(false);
  const displayDate = a.displayDate || new Date();
  const screen = calendarScreenData({
    shifts: a.shifts,
    config: a.config,
    selectedDate: a.selectedDate,
    displayDate,
    calculateEarned: a.calculateEarned,
    sections,
    sectionIds: CALENDAR_SECTIONS.map((s) => s.id),
    bottomPad,
  });
  const gestureRefs = useMemo(() => ({ month: a.calendarMonthPanRef }), [a.calendarMonthPanRef]);
  const onAction = (spec) => {
    const args = spec.args || {};
    if (spec.action === "calendarDay") {
      if (/^\d{4}-\d{2}-\d{2}$/.test(String(args.date))) onDayPress(args.date);
      return true;
    }
    if (spec.action === "calendarMonth") {
      const offset = Math.max(-12, Math.min(12, Math.round(Number(args.offset) || 0)));
      if (offset) onMonthChange(new Date(displayDate.getFullYear(), displayDate.getMonth() + offset, 1));
      return true;
    }
    if (spec.action === "calendarPickMonth") {
      setPicking(true);
      return true;
    }
    return false;
  };
  return (
    <>
      <ReactAppBlock
        code={SALARY_SCREENS.calendar}
        height={0}
        engine={engine}
        data={{ screen }}
        builtIn
        onAction={onAction}
        gestureRefs={gestureRefs}
      />
      <MonthYearPicker
        visible={picking}
        value={displayDate}
        onSelect={(d) => onMonthChange(new Date(d.getFullYear(), d.getMonth(), 1))}
        onClose={() => setPicking(false)}
      />
    </>
  );
}
