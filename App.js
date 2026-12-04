import { StatusBar } from "expo-status-bar";
import React, { useState, useEffect, useRef } from "react";
import {
  StyleSheet,
  SafeAreaView,
  Animated,
  Alert,
  Linking,
  View,
  ActivityIndicator,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import {
  GestureHandlerRootView,
  PanGestureHandler,
} from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

import Header from "./src/components/Header.js";
import MonthNavigator from "./src/components/MonthNavigator.js";
import CalendarView from "./src/components/CalendarView.js";
import ListView from "./src/components/ListView.js";
import AdvancedStats from "./src/components/AdvancedStats.js";
import YearlyStats from "./src/components/YearlyStats.js";
import ModalManager from "./src/components/ModalManager.js";
import FloatingButton from "./src/components/FloatingButton.js";
import SideDrawer from "./src/components/SideDrawer.js";
import BottomTabs from "./src/components/BottomTabs.js";
import ShiftClockBar from "./src/components/ShiftClockBar.js";
import useShiftClock from "./src/hooks/useShiftClock.js";
import useShiftShortcuts from "./src/hooks/useShiftShortcuts.js";

import useShifts from "./src/hooks/useShifts.js";
import useSettings from "./src/hooks/useSettings.js";
import useSwipeNavigation from "./src/hooks/useSwipeNavigation.js";
import { parseDateLocal, formatDateLocal } from "./src/utils/shiftFilters.js";
import { darkTheme as T } from "./src/constants/theme.js";
import { calculateNetSalary } from "./src/utils/calculations.js";
import { backupData } from "./src/utils/exportUtils.js";
import {
  buildBackup,
  parseBackup,
  jobsMissingFromBackup,
} from "./src/utils/backup.js";
import useBackupReminder from "./src/hooks/useBackupReminder.js";
import useNotificationPermissionAtLaunch from "./src/hooks/useNotificationPermissionAtLaunch.js";
import useWidgetSync from "./src/hooks/useWidgetSync.js";
import OnboardingScreen from "./src/screens/OnboardingScreen.js";
import JobSwitcher from "./src/components/JobSwitcher.js";
import { MAIN_JOB_ID, getJobs } from "./src/utils/jobs.js";
import { isGlobalWorker, getStandardMonthlyHours } from "./src/utils/employment.js";

const VIEW_ORDER = ["yearly", "stats", "list", "calendar"];

export default function App() {
  const {
    loaded: settingsLoaded,
    config,
    fullConfig,
    saveConfig,
    saveFullConfig,
    setActiveJob,
    restoreConfig,
  } = useSettings();
  const {
    shifts,
    shiftsByJob,
    calculateEarned,
    getFilteredShifts,
    handleSaveShift,
    saveShiftForJob,
    handleDeleteShift,
    handleDuplicateShift,
    restoreShifts,
    restoreAllShifts,
    removeJobShifts,
  } = useShifts(config, fullConfig);

  const [onboardingDone, setOnboardingDone] = useState(null); // null = loading

  useEffect(() => {
    AsyncStorage.getItem("onboarding_done").then((val) => {
      setOnboardingDone(!!val);
    });
  }, []);

  const handleOnboardingComplete = async (onboardingConfig, restoredData) => {
    saveConfig({ ...config, ...onboardingConfig });
    if (restoredData) handleRestore(restoredData);
    await AsyncStorage.setItem("onboarding_done", "1");
    setOnboardingDone(true);
  };

  const [viewMode, setViewMode] = useState(config.defaultView || "calendar");
  // Lets the calendar grid claim horizontal swipes (month change) first;
  // swipes elsewhere on the calendar page switch tabs like other pages.
  const calendarMonthPanRef = useRef(null);
  const [displayDate, setDisplayDate] = useState(new Date());
  const [modals, setModals] = useState({
    settings: false,
    add: false,
    quickAdd: false,
    payslip: false,
  });
  const [selectedDate, setSelectedDate] = useState(formatDateLocal(new Date()));
  const [editingData, setEditingData] = useState(null);
  const [lastTappedDate, setLastTappedDate] = useState(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Improved swipe navigation with velocity detection and animations
  // Only include enabled modules in swipe order
  const activeViews = VIEW_ORDER.filter(
    (v) => (config.enabledModules || {})[v] !== false
  );
  const { translateX, handleGestureEvent, handleGestureStateChange } =
    useSwipeNavigation(activeViews, viewMode, setViewMode);

  const openEditModal = (date, data) => {
    setSelectedDate(date);
    setEditingData(data);
    setModals((prev) => ({ ...prev, add: true }));
  };

  const openAddModal = (date) => {
    setSelectedDate(date);
    setEditingData(null);
    setModals((prev) => ({ ...prev, quickAdd: true }));
  };

  const onSaveShift = (date, data) => {
    handleSaveShift(date, data);
    setModals((prev) => ({ ...prev, add: false, quickAdd: false }));
    setEditingData(null);
  };

  const onDuplicateShift = (targetDate, data) => {
    handleDuplicateShift(targetDate, data, () => {
      setSelectedDate(targetDate);
      setEditingData(null);
      setModals((prev) => ({ ...prev, add: false }));
    });
  };

  // Replaces everything on the phone with the backup: config, every job's
  // shifts, and drops jobs that are not in the backup.
  const handleRestore = (data) => {
    const backup = parseBackup(data);
    const removed = jobsMissingFromBackup(fullConfig, backup.config);
    if (removed.length) removeJobShifts(removed);
    restoreConfig(backup.config);
    restoreAllShifts(backup.jobShifts);
  };

  const backupPayload = () => buildBackup(fullConfig, shiftsByJob);

  const runBackup = () =>
    backupData(backupPayload()).catch(() =>
      Alert.alert("שגיאה", "הגיבוי נכשל"),
    );

  useNotificationPermissionAtLaunch({ ready: onboardingDone === true });

  useBackupReminder({
    ready: onboardingDone === true,
    shiftsByJob,
    onBackup: runBackup,
  });

  const handleSaveFullConfig = (newFull) => {
    const kept = new Set(getJobs(newFull).map((j) => j.id));
    const removed = getJobs(fullConfig)
      .map((j) => j.id)
      .filter((id) => !kept.has(id));
    if (removed.length) removeJobShifts(removed);
    saveFullConfig(newFull);
  };

  const showMonthNav = viewMode === "list" || viewMode === "stats";
  const showListFab = viewMode === "list";

  // The live shift clock, shared by the clock bar and the app icon's
  // long-press quick actions.
  const clock = useShiftClock();

  // Auto-saves a clocked shift, no modal needed. It goes to the job the
  // clock was started for, even if another job is on screen now; `show`
  // switches to that job so the new shift is visible.
  const handleClockShiftEnd = (clockData, { show = false } = {}) => {
    const jobs = getJobs(fullConfig);
    const jobId = jobs.some((j) => j.id === clockData.jobId)
      ? clockData.jobId
      : config.jobId;
    saveShiftForJob(jobId, clockData.date, {
      type: "עבודה",
      startTime: clockData.startTime,
      endTime: clockData.endTime,
      totalHours: clockData.totalHours,
      bonus: "0",
      hourlyPercent: "100",
      notes: "",
    });
    if (show && jobId !== config.jobId) setActiveJob(jobId);
  };

  useShiftShortcuts({
    ready: settingsLoaded && clock.loaded && onboardingDone === true,
    clock,
    jobs: getJobs(fullConfig),
    activeJobId: config.jobId,
    onStart: async (jobId) => {
      const id = jobId || config.jobId;
      if (id !== config.jobId) setActiveJob(id);
      await clock.clockIn(id);
    },
    onEnd: async () => {
      const result = await clock.clockOut();
      if (result) handleClockShiftEnd(result, { show: true });
    },
  });

  // Home screen widget: today's hours, month pay, and start/end shift
  // buttons that open the app through the same path as the quick actions.
  useWidgetSync({
    ready: settingsLoaded && clock.loaded && onboardingDone === true,
    fullConfig,
    shiftsByJob,
    clockStart: clock.clockedIn ? clock.startTime : null,
    clockJobId: clock.jobId,
  });

  // Show loading spinner while checking AsyncStorage
  if (onboardingDone === null) {
    return (
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: "#fff" }}>
        <ActivityIndicator size="large" color={T.accent} />
      </View>
    );
  }

  // Show onboarding on first launch
  if (onboardingDone === false) {
    return (
      <SafeAreaProvider>
        <OnboardingScreen
          onComplete={handleOnboardingComplete}
          onRestore={(data) => {
            // preview only — actual restore happens in handleOnboardingComplete
          }}
        />
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <GestureHandlerRootView style={styles.root}>
        <BottomSheetModalProvider>
          <SafeAreaView style={styles.container}>
            <StatusBar style="light" />

            <Header
              viewMode={viewMode}
              setViewMode={setViewMode}
              onOpenMenu={() => setDrawerOpen(true)}
            />

            <JobSwitcher
              jobs={getJobs(fullConfig)}
              activeJobId={config.jobId}
              onSelect={setActiveJob}
            />

            <ShiftClockBar
              clock={clock}
              onShiftEnd={handleClockShiftEnd}
              config={config}
              shifts={shifts}
            />

            <PanGestureHandler
              onGestureEvent={handleGestureEvent}
              onHandlerStateChange={handleGestureStateChange}
              activeOffsetX={[-10, 10]}
              failOffsetY={[-100, 100]}
              waitFor={calendarMonthPanRef}
            >
              <Animated.View
                style={[styles.mainArea, { transform: [{ translateX }] }]}
              >
                {showMonthNav && (
                  <MonthNavigator
                    displayDate={displayDate}
                    onChangeMonth={setDisplayDate}
                  />
                )}

                {viewMode === "calendar" && (
                  <CalendarView
                    monthPanRef={calendarMonthPanRef}
                    shifts={shifts}
                    config={config}
                    selectedDate={selectedDate}
                    displayDate={displayDate}
                    calculateEarned={calculateEarned}
                    onDeleteShift={handleDeleteShift}
                    onMonthChange={(nextDate) => {
                      setDisplayDate(nextDate);
                      const first = new Date(
                        nextDate.getFullYear(),
                        nextDate.getMonth(),
                        1,
                      );
                      setSelectedDate(formatDateLocal(first));
                      setLastTappedDate(null);
                    }}
                    onDayPress={(dateString) => {
                      setSelectedDate(dateString);
                      setDisplayDate(parseDateLocal(dateString));
                      if (shifts[dateString]) {
                        if (lastTappedDate === dateString) {
                          openEditModal(dateString, shifts[dateString]);
                        } else {
                          setLastTappedDate(dateString);
                        }
                      } else {
                        openAddModal(dateString);
                      }
                    }}
                  />
                )}

                {viewMode === "list" && (
                  <ListView
                    monthlyShifts={getFilteredShifts(displayDate)}
                    onDelete={handleDeleteShift}
                    onShiftPress={openEditModal}
                    hoursOnly={isGlobalWorker(config)}
                    jobName={config.hasMultipleJobs ? config.jobName : null}
                    standardHours={
                      isGlobalWorker(config) ? getStandardMonthlyHours(config) : null
                    }
                  />
                )}

                {viewMode === "stats" && (
                  <AdvancedStats
                    monthlyShifts={getFilteredShifts(displayDate)}
                    shifts={shifts}
                    config={config}
                    fullConfig={fullConfig}
                    shiftsByJob={shiftsByJob}
                    displayDate={displayDate}
                    calculateEarned={calculateEarned}
                    onOpenPayslip={() =>
                      setModals((prev) => ({ ...prev, payslip: true }))
                    }
                  />
                )}

                {viewMode === "yearly" && (
                  <YearlyStats
                    shifts={shifts}
                    config={config}
                    fullConfig={fullConfig}
                    shiftsByJob={shiftsByJob}
                    calculateEarned={calculateEarned}
                  />
                )}
              </Animated.View>
            </PanGestureHandler>

            <ModalManager
              modals={modals}
              setModals={setModals}
              config={config}
              fullConfig={fullConfig}
              shifts={shifts}
              shiftsByJob={shiftsByJob}
              backupPayload={backupPayload}
              monthlyShifts={getFilteredShifts(displayDate)}
              displayDate={displayDate}
              selectedDate={selectedDate}
              editingData={editingData}
              setEditingData={setEditingData}
              onSaveShift={onSaveShift}
              onDuplicateShift={onDuplicateShift}
              onRestore={handleRestore}
              onSaveConfig={(newC) => {
                handleSaveFullConfig(newC);
                setModals((prev) => ({ ...prev, settings: false }));
                // If current view was disabled, redirect to new default
                const modules = newC.enabledModules || {};
                if (modules[viewMode] === false) {
                  setViewMode(newC.defaultView || "calendar");
                }
              }}
            />

            <FloatingButton
              isVisible={showListFab}
              onPress={() => {
                const today = formatDateLocal(new Date());
                openAddModal(today);
              }}
            />

            <BottomTabs
              viewMode={viewMode}
              setViewMode={setViewMode}
              enabledModules={config.enabledModules}
            />

            <SideDrawer
              isOpen={drawerOpen}
              onClose={() => setDrawerOpen(false)}
              config={config}
              shifts={getFilteredShifts(displayDate)}
              onAction={(type) => {
                setDrawerOpen(false);
                if (type === "settings") {
                  setModals((m) => ({ ...m, settings: true }));
                } else if (type === "stats") {
                  setViewMode("stats");
                } else if (type === "payslip") {
                  setModals((m) => ({ ...m, payslip: true }));
                } else if (type === "whatsapp") {
                  const shiftsArray = Object.entries(shifts).map(
                    ([date, data]) => ({ ...data, date }),
                  );
                  const stats = calculateNetSalary(shiftsArray, config);
                  let msg = `*דוח שכר ל-${config.userName}*${config.hasMultipleJobs ? ` (${config.jobName})` : ""}\n\n`;
                  Object.keys(shifts)
                    .sort()
                    .forEach((date) => {
                      const s = shifts[date];
                      msg += `• ${date}: ${s.type} (${s.totalHours} שעות)\n`;
                    });
                  msg += `\n*סיכום:*\nברוטו: ₪${Math.round(stats.gross).toLocaleString()}\nנטו משוער: *₪${Math.round(stats.net).toLocaleString()}*`;
                  Linking.openURL(
                    `whatsapp://send?text=${encodeURIComponent(msg)}`,
                  ).catch(() => Alert.alert("שגיאה", "ודא ש-WhatsApp מותקן"));
                } else if (type === "backup") {
                  runBackup();
                } else if (type === "reset") {
                  Alert.alert(
                    "איפוס נתונים",
                    "האם אתה בטוח שברצונך לאפס את כל נתוני החודש?",
                    [
                      { text: "ביטול", style: "cancel" },
                      {
                        text: "איפוס",
                        style: "destructive",
                        onPress: () => restoreShifts({}),
                      },
                    ],
                  );
                } else if (type === "info") {
                  Alert.alert(
                    "מידע",
                    "SalaryApp v1.2.0\nניהול שכר פרימיום לעובדים חכמים.",
                  );
                }
              }}
            />
          </SafeAreaView>
        </BottomSheetModalProvider>
      </GestureHandlerRootView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  container: {
    flex: 1,
    backgroundColor: T.bg,
  },
  mainArea: {
    flex: 1,
  },
});
