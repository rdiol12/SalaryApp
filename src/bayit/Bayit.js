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
  AppState,
  useColorScheme,
  Platform,
  Share,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import {
  GestureHandlerRootView,
  PanGestureHandler,
} from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

import Header from "../apps/salary/components/Header.js";
import ModalManager from "../apps/salary/components/ModalManager.js";
import {
  getShiftColorPresets,
  getShiftColorLabel,
  upsertShiftColorPreset,
  sameHours,
} from "../apps/salary/utils/shiftColors.js";
import FloatingButton from "../shared/components/FloatingButton.js";
import SideDrawer from "../apps/salary/components/SideDrawer.js";
import { pickAndRestoreBackup } from "../apps/salary/components/settings/DataManagement.js";
import BottomTabs from "../shared/components/BottomTabs.js";
import ShiftClockBar from "../apps/salary/components/ShiftClockBar.js";
import useShiftClock from "../apps/salary/hooks/useShiftClock.js";
import useShiftShortcuts from "./services/useShiftShortcuts.js";
import useShiftAlerts from "./services/useShiftAlerts.js";

import useShifts from "../apps/salary/hooks/useShifts.js";
import useSettings from "../apps/salary/hooks/useSettings.js";
import useSwipeNavigation from "../apps/salary/hooks/useSwipeNavigation.js";
import {
  parseDateLocal,
  formatDateLocal,
  formatMonthLabel,
} from "../apps/salary/utils/shiftFilters.js";
import {
  isTimedShift,
  mergeShifts,
  LONG_SHIFT_HOURS,
} from "../apps/salary/utils/shiftUtils.js";
import { monthKeyOf } from "../apps/salary/utils/bonuses.js";
import {
  darkTheme as T,
  themedStyles,
  resolveThemeName,
  setThemeName,
  setThemeOverride,
  applyNativeColorScheme,
} from "../shared/theme.js";
import { calculateNetSalary } from "../apps/salary/utils/calculations.js";
import { backupData } from "../apps/salary/utils/exportUtils.js";
import {
  buildBackup,
  parseBackup,
  jobsMissingFromBackup,
} from "../apps/salary/utils/backup.js";
import useBackupReminder from "./services/useBackupReminder.js";
import useNotificationPermissionAtLaunch from "./hooks/useNotificationPermissionAtLaunch.js";
import useWidgetSync from "./services/useWidgetSync.js";
import useWidgetLinks from "./services/useWidgetLinks.js";
import OnboardingScreen from "../apps/salary/screens/OnboardingScreen.js";
import SandboxOnboardingScreen from "../apps/salary/sandbox/OnboardingScreen.js";
import { usesSandboxScreen, anySandboxScreenOn, setSandboxSafeMode, allSandboxScreensOff } from "../apps/salary/sandbox/sandboxScreenList.js";
import AuthScreen from "./AuthScreen.js";
import JobSwitcher from "../apps/salary/components/JobSwitcher.js";
import { MAIN_JOB_ID, getJobs } from "../apps/salary/utils/jobs.js";
import useLayout from "./engine/useLayout.js";
import { useLayoutHistory } from "./engine/history.js";
import { useSafeMode } from "./engine/safeMode.js";
import SafeModeBanner from "./engine/SafeModeBanner.js";
import { visibleTabPages } from "./engine/layout.js";
import { buildDataContext } from "./engine/dataContext.js";
import { createActionRunner } from "./engine/actions.js";
import { EngineContext, PageView } from "./engine/Renderer.js";
import LayoutEditor from "./engine/LayoutEditor.js";
import { getCustomFields } from "./engine/customFields.js";
import { widgetCardOf } from "./engine/widgetCard.js";
import { t as tr, setLanguage, detectLanguage, appName } from "../shared/i18n";
import { ScriptHostProvider, useScriptHost } from "./engine/scripts/ScriptHost.js";
import { ScriptTriggers } from "./engine/scripts/triggers.js";
import { runScriptWith } from "./engine/blocks/script.js";
import { useMiniAppEngine } from "./engine/MiniAppScreen.js";
import MiniAppsManager, { importPicked, HomeScreenSheet } from "./engine/MiniAppsManager.js";
import {
  getMiniApps,
  findMiniApp,
  saveMiniApp,
  removeMiniApp,
  getMiniAppStore,
  setMiniAppStore,
  miniAppLayout,
  mergeFromFiles,
  createMiniApp,
  miniAppIdFromUrl,
} from "./engine/miniApps.js";
import { themeOverrideOf, fontFamilyFor } from "./engine/miniAppTheme.js";
import { readMiniAppFiles, writeMiniAppFiles, keepImage, readOutsideFile } from "./engine/miniAppFiles.js";
import { loadAllAppDbs, allAppDbs, restoreAppDbs } from "./engine/appDb.js";
import { copyOpenedFile } from "../shared/widgetBridge.js";
import useMiniAppLinks, { peekStartLink } from "./hooks/useMiniAppLinks.js";
import { appIdOfQuickAction } from "./engine/appSystem.js";
import { initialQuickAction } from "../apps/salary/utils/quickActions.js";
import useAppWidgets from "./hooks/useAppWidgets.js";
import useAppSystem, { noteAppOpened } from "./hooks/useAppSystem.js";
import { appIndex, appsForShare, pickedShareApp } from "./engine/appSystem.js";
import { giveShareTo } from "./engine/shareInbox.js";
import { setLaunch, hasLaunch } from "./engine/appExtras.js";
import { RunningApp, AppSwitcher, withOpened, snapView } from "./OpenApps.js";
import { setActiveAppId } from "./engine/activeApp.js";
import { isKnownBlockType } from "./engine/registry.js";
import { runPhoneAction } from "./engine/phoneActions.js";
import { scheduleAppNotification, notificationsAllowed, mayShowNotification, askNotificationsText, saveAppNotificationIcon } from "./engine/appNotifications.js";
import { setNotificationFilter } from "../shared/notifications.js";
import { NotifyIconKeeper } from "./engine/AppIconMaker.js";
import { deleteAppFiles } from "./engine/deleteApp.js";
import Launcher, { SALARY_APP_ID } from "./Launcher.js";
import BayitSettings from "./BayitSettings.js";
import IpaApps from "./IpaApps.js";
import { lastLaunchError, loadIpaApps, installedCode, appStatus, launchApp, absUri } from "./engine/ipaApps.js";
import * as IpaFS from "expo-file-system/legacy";
import { SALARY_ICON_BASE64, SALARY_ICON_URI } from "../apps/salary/salaryIcon.js";
import AppSplash from "./AppSplash.js";
import { APP_ICON_BASE64 } from "./engine/appIconBase64.js";

/** An app picked from the long-press menu of בית's icon, at launch. */
const safeQuickActionApp = () => {
  try {
    return appIdOfQuickAction(initialQuickAction()) || null;
  } catch {
    return null;
  }
};

/** Time in the background after which the app lock asks again. */
const LOCK_AFTER_MS = 60 * 1000;

/** Alert with buttons; resolves with the key of the button pressed. */
const askChoice = (title, message, buttons) =>
  new Promise((resolve) => {
    const fallback = buttons.find((b) => b.style === "cancel") || buttons[0];
    Alert.alert(
      title,
      message,
      buttons.map((b) => ({ text: b.text, style: b.style, onPress: () => resolve(b.key) })),
      { cancelable: true, onDismiss: () => resolve(fallback.key) },
    );
  });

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
    loaded: shiftsLoaded,
    shifts,
    shiftsByJob,
    calculateEarned,
    getFilteredShifts,
    handleSaveShift,
    saveShiftForJob,
    handleDeleteShift,
    deleteShifts,
    handleDuplicateShift,
    restoreAllShifts,
    removeJobShifts,
    recolorShifts,
  } = useShifts(config, fullConfig);

  // Changes that build on the latest config (mini app saves can come
  // several in a row, before the next render).
  const fullConfigRef = useRef(fullConfig);
  fullConfigRef.current = fullConfig;
  const updateFullConfig = (change) => {
    const next = change(fullConfigRef.current);
    if (!next) return;
    fullConfigRef.current = next;
    saveFullConfig(next);
  };

  // A mini app open full screen (from "My apps" or its home screen icon).
  // Its own look replaces the app's while it is open.
  // (The app on screen. Others may be open behind it: openIds.)
  const [openMiniId, setOpenMiniId] = useState(null);
  setActiveAppId(openMiniId);
  // Every app open now, the salary app included, oldest first. The ones not
  // on screen stay mounted, hidden, as they were left (OpenApps.js), until
  // they are closed in the open apps switcher.
  const [openIds, setOpenIds] = useState([]);
  // A picture of each open app's screen, for its card in the switcher.
  const [appSnaps, setAppSnaps] = useState({});
  const [switcherOpen, setSwitcherOpen] = useState(false);
  // Bumped to start an open app over (it was opened with something new to read).
  const [appRuns, setAppRuns] = useState({});
  const salaryViewRef = useRef(null);
  const resetSalaryView = useRef(null);
  // Bayit's home screen (Launcher): every app as a tile. It covers the
  // salary app, which stays mounted under it so its month, tab and open
  // sheets are kept when the user comes back.
  const [homeOpen, setHomeOpen] = useState(true);
  // The link that started בית, read before the first screen: an app's home
  // screen icon opens straight into that app, without showing בית's home
  // screen first. undefined = not read yet, null = no app link.
  const [launchLink, setLaunchLink] = useState(undefined);
  // A user-built app that the launch link is about to open (its files load
  // a moment later): the home screen stays hidden until it is open.
  const [linkApp, setLinkApp] = useState(null);
  useEffect(() => {
    let done = false;
    const finish = (url) => {
      if (done) return;
      done = true;
      // A home screen icon: its link, or the link a Shortcuts icon left
      // ("פתיחת אפליקציה בבית"), or an app on the long-press menu.
      const id =
        miniAppIdFromUrl(url) ||
        miniAppIdFromUrl(peekStartLink()) ||
        safeQuickActionApp();
      if (id === SALARY_APP_ID) setHomeOpen(false);
      else if (id) setLinkApp(id);
      setLaunchLink(id || null);
    };
    Linking.getInitialURL().then(finish).catch(() => finish(null));
    // Never wait long for it.
    const timer = setTimeout(() => finish(null), 800);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!linkApp) return;
    if (openMiniId) return setLinkApp(null);
    // The app was not found (or onboarding is still ahead): show home.
    const timer = setTimeout(() => setLinkApp(null), 4000);
    return () => clearTimeout(timer);
  }, [linkApp, openMiniId]);
  const openSalary = () => {
    setOpenMiniId(null);
    setHomeOpen(false);
    setSwitcherOpen(false);
  };
  // The salary app is on screen: it counts as open (for the switcher).
  useEffect(() => {
    if (!homeOpen && !openMiniId) setOpenIds((ids) => (ids[ids.length - 1] === SALARY_APP_ID ? ids : withOpened(ids, SALARY_APP_ID)));
  }, [homeOpen, openMiniId]);
  // Leaving an app goes back to the home screen; the app stays open.
  const closeMini = () => {
    setOpenMiniId(null);
    setHomeOpen(true);
  };
  // From the salary app to the home screen (or the switcher), with a
  // picture of where it was left.
  const leaveSalary = async (toSwitcher) => {
    const uri = await snapView(salaryViewRef);
    if (uri) setAppSnaps((m) => ({ ...m, [SALARY_APP_ID]: uri }));
    if (toSwitcher) setSwitcherOpen(true);
    else setHomeOpen(true);
  };
  // Closing an app for real (the switcher, or the app ended itself).
  const quitApp = (id) => {
    setOpenIds((ids) => ids.filter((x) => x !== id));
    setAppSnaps(({ [id]: _, ...rest }) => rest);
    if (id === SALARY_APP_ID) {
      // It stays mounted under the home screen: back to its first screen.
      setModals((m) => Object.fromEntries(Object.keys(m).map((k) => [k, false])));
      setDisplayDate(new Date());
      resetSalaryView.current?.();
      setHomeOpen(true);
    } else if (openMiniIdRef.current === id) {
      setOpenMiniId(null);
      setHomeOpen(true);
    }
  };
  const openMiniIdRef = useRef(openMiniId);
  openMiniIdRef.current = openMiniId;
  const openMini = openMiniId ? findMiniApp(fullConfig, openMiniId) : null;
  const miniOverride = openMini ? themeOverrideOf(openMini.theme, openMini.id) : null;
  if (miniOverride) miniOverride.fontFamily = fontFamilyFor(miniOverride.font, Platform.OS);
  setThemeOverride(miniOverride);

  // Light / dark colors: the user's choice, or the phone's for "system".
  // The palette is switched here, before any child draws; App re-renders
  // its whole tree when it changes, so every screen (and an open sheet,
  // with its unsaved edits) redraws with the new colors right away.
  const systemScheme = useColorScheme();
  const themeMode = fullConfig.themeMode || "system";
  const themeName = resolveThemeName(themeMode, systemScheme);
  setThemeName(themeName);
  // Language works the same way: set before any child draws, and the tree is
  // re-mounted (key below) so every screen redraws in it.
  // A new user who has not picked one yet gets the phone's language.
  const [onboardingDone, setOnboardingDone] = useState(null); // null = loading
  const language = fullConfig.language
    ? fullConfig.language === "en" ? "en" : "he"
    : onboardingDone === false ? detectLanguage() : "he";
  setLanguage(language);
  useEffect(() => {
    applyNativeColorScheme(themeMode);
  }, [themeMode]);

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

  // Pages, tab order and each page's blocks come from the UI engine's
  // layout (src/bayit/engine). Page ids are the view modes.
  // Safe mode: after repeated crashes at launch, draw the default screens.
  // The sandbox salary screens count as custom screens too: safe mode draws
  // the old ones for that launch.
  const safeMode = useSafeMode(!!fullConfig.uiLayout || anySandboxScreenOn(fullConfig));
  setSandboxSafeMode(safeMode.safeMode);
  const layout = useLayout(safeMode.ready && !safeMode.safeMode ? fullConfig.uiLayout : null);
  const layoutHistory = useLayoutHistory();
  // fire(event, payload) for scripts that run on events (set by ScriptTriggers).
  const scriptEvents = useRef(null);
  // Every layout change keeps the one it replaces, for undo.
  const setUiLayout = (next) => {
    const { uiLayout, ...rest } = fullConfig;
    saveFullConfig(next ? { ...rest, uiLayout: next } : rest);
  };
  const changeLayout = (next) => {
    layoutHistory.push(fullConfig.uiLayout || null);
    setUiLayout(next);
  };
  const undoLayout = () => {
    const prev = layoutHistory.take(0);
    if (prev !== undefined) setUiLayout(prev);
  };
  const restoreLayoutVersion = (index) => {
    const entry = layoutHistory.entries[index];
    if (entry) changeLayout(entry.layout);
  };
  const [layoutEditorOpen, setLayoutEditorOpen] = useState(false);
  const [viewMode, setViewMode] = useState(config.defaultView || "calendar");
  // Monthly screen: show every job together instead of the selected one.
  const [allJobsView, setAllJobsView] = useState(false);
  // The first render uses the default config; once the saved settings are
  // loaded, open on the start screen chosen in settings.
  const startViewApplied = useRef(false);
  useEffect(() => {
    if (!settingsLoaded || !safeMode.ready || startViewApplied.current) return;
    startViewApplied.current = true;
    const start = config.defaultView || "calendar";
    if ((config.enabledModules || {})[start] !== false && layout.pages[start]) setViewMode(start);
  }, [settingsLoaded, safeMode.ready]);
  // Closing the salary app in the switcher: back on its start screen.
  resetSalaryView.current = () => {
    const start = config.defaultView || "calendar";
    if ((config.enabledModules || {})[start] !== false && layout.pages[start]) setViewMode(start);
    setAllJobsView(false);
  };
  // Lets the calendar grid claim horizontal swipes (month change) first;
  // swipes elsewhere on the calendar page switch tabs like other pages.
  const calendarMonthPanRef = useRef(null);
  const [displayDate, setDisplayDate] = useState(new Date());
  const [modals, setModals] = useState({
    settings: false,
    add: false,
    quickAdd: false,
    payslip: false,
    about: false,
  });
  const [selectedDate, setSelectedDate] = useState(formatDateLocal(new Date()));
  const [editingData, setEditingData] = useState(null);
  const [lastTappedDate, setLastTappedDate] = useState(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Improved swipe navigation with velocity detection and animations
  // Only include enabled pages in swipe order
  const tabPages = visibleTabPages(layout, config.enabledModules);
  const activeViews = tabPages.map((p) => p.id);
  // The page shown is gone (safe mode, undo, an imported layout): show the first tab.
  useEffect(() => {
    if (safeMode.ready && !layout.pages[viewMode] && activeViews[0]) setViewMode(activeViews[0]);
  }, [layout, viewMode, safeMode.ready]);
  const currentPage = layout.pages[viewMode] || null;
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

  const closeShiftModals = () => {
    setModals((prev) => ({ ...prev, add: false, quickAdd: false }));
    setEditingData(null);
  };

  // Shifts are kept one per day: a new shift on a day that already has one
  // asks whether to add its hours to that day or replace it.
  const onSaveShift = async (date, rawData) => {
    // The shift editor sends the meaning of the shift's color with it: that
    // belongs to the app-wide color presets, not to the shift.
    const { colorLabel, ...data } = rawData || {};
    if (!data.color) delete data.color;
    const previousColor = editingData?.color || null;
    if (data.color) saveColorPreset(data.color, colorLabel);
    const colorName = data.color
      ? String(colorLabel ?? getShiftColorLabel(fullConfig, data.color)).trim()
      : "";

    const existing = shifts[date];
    const isSameShift = editingData && date === selectedDate;
    if (!existing || isSameShift) {
      handleSaveShift(date, data);
      closeShiftModals();
      offerColorForExisting(data, previousColor, colorName);
      return;
    }
    const canMerge = isTimedShift(existing.type) && isTimedShift(data.type);
    const choice = await askChoice(
      tr("כבר יש משמרת ביום הזה"),
      `${date}: ${existing.type}${existing.startTime ? ` ${existing.startTime}-${existing.endTime}` : ""}`,
      [
        { key: "cancel", text: tr("ביטול"), style: "cancel" },
        ...(canMerge ? [{ key: "merge", text: tr("הוסף את השעות ליום") }] : []),
        { key: "replace", text: tr("החלף את הקיימת"), style: "destructive" },
      ],
    );
    if (choice === "cancel") return;
    handleSaveShift(date, choice === "merge" ? mergeShifts(existing, data) : data);
    closeShiftModals();
    offerColorForExisting(data, previousColor, colorName);
  };

  // Saves a color and what it means, for the whole app, when it is new or
  // its meaning changed.
  const saveColorPreset = (color, label) => {
    const known = getShiftColorPresets(fullConfig).find(
      (p) => p.color === String(color).toUpperCase(),
    );
    const text = String(label ?? known?.label ?? "").trim();
    if (known && known.label === text) return;
    saveFullConfig({
      ...fullConfig,
      shiftColors: upsertShiftColorPreset(fullConfig, color, text),
    });
  };

  // After a shift gets a new color, asks whether shifts already in the app
  // should get it too.
  const offerColorForExisting = async (data, previousColor, label) => {
    if (!data.color || data.color === previousColor) return;
    const hasHours = isTimedShift(data.type) && data.startTime && data.endTime;
    const choice = await askChoice(
      tr("להחיל את הצבע על משמרות קיימות?"),
      label
        ? tr("הצבע \"{0}\" נשמר. לצבוע בו גם משמרות שכבר באפליקציה?", label)
        : tr("הצבע נשמר. לצבוע בו גם משמרות שכבר באפליקציה?"),
      [
        { key: "one", text: tr("רק המשמרת הזו"), style: "cancel" },
        ...(hasHours
          ? [{ key: "hours", text: tr("כל המשמרות {0}-{1}", data.startTime, data.endTime) }]
          : []),
        { key: "all", text: tr("כל המשמרות באפליקציה") },
      ],
    );
    if (choice === "hours") recolorShifts(data.color, sameHours(data));
    else if (choice === "all") recolorShifts(data.color, () => true);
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
    if (backup.appDbs) restoreAppDbs(backup.appDbs);
  };

  const backupPayload = () => buildBackup(fullConfig, shiftsByJob, Date.now(), allAppDbs());

  const runBackup = () =>
    backupData(backupPayload()).catch(() =>
      Alert.alert(tr("שגיאה"), tr("הגיבוי נכשל")),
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


  // The live shift clock, shared by the clock bar and the app icon's
  // long-press quick actions.
  const clock = useShiftClock();

  // Auto-saves a clocked shift, no modal needed. It goes to the job the
  // clock was started for, even if another job is on screen now; `show`
  // switches to that job so the new shift is visible.
  // A day that already has a shift gets the clocked hours added to it,
  // unless the worker chooses to replace it. A very long shift (clock left
  // running) is saved, then the worker is offered to fix its times.
  const shiftsByJobRef = useRef(shiftsByJob);
  shiftsByJobRef.current = shiftsByJob;
  // replace: save over a shift already on that day without asking (the
  // Live Activity's stop button, where nobody is there to answer).
  const handleClockShiftEnd = async (clockData, { show = false, replace = false } = {}) => {
    const jobs = getJobs(fullConfig);
    const jobId = jobs.some((j) => j.id === clockData.jobId)
      ? clockData.jobId
      : config.jobId;
    const clocked = {
      type: "עבודה",
      startTime: clockData.startTime,
      endTime: clockData.endTime,
      totalHours: clockData.totalHours,
      bonus: "0",
      hourlyPercent: "100",
      notes: "",
    };
    const existing = shiftsByJobRef.current?.[jobId]?.[clockData.date];
    let toSave = clocked;
    // The worker already chose at clock-in (startClock): no second question.
    if (existing && clockData.mode === "add" && isTimedShift(existing.type)) {
      toSave = mergeShifts(existing, clocked);
    } else if (existing && clockData.mode === "replace") {
      toSave = clocked;
    } else if (existing && !replace) {
      const canMerge = isTimedShift(existing.type);
      const choice = await askChoice(
        tr("כבר יש משמרת ביום הזה"),
        tr("{0}: {1}{2}\nהמשמרת שנמדדה: {3}-{4}", clockData.date, existing.type, existing.startTime ? ` ${existing.startTime}-${existing.endTime}` : "", clocked.startTime, clocked.endTime),
        canMerge
          ? [
              { key: "merge", text: tr("הוסף את השעות ליום") },
              { key: "replace", text: tr("החלף את הקיימת"), style: "destructive" },
            ]
          : [
              { key: "keep", text: tr("השאר {0}", existing.type) },
              { key: "replace", text: tr("שמור את המשמרת במקום"), style: "destructive" },
            ],
      );
      if (choice === "keep") return;
      if (choice === "merge") toSave = mergeShifts(existing, clocked);
    }
    saveShiftForJob(jobId, clockData.date, toSave);
    // Scripts that run when a shift ends (after it is saved).
    setTimeout(() => scriptEvents.current?.("shiftEnd", { date: clockData.date, shift: toSave, jobId }), 300);
    if (show || Number(clocked.totalHours) > LONG_SHIFT_HOURS) setHomeOpen(false);
    if ((show || Number(clocked.totalHours) > LONG_SHIFT_HOURS) && jobId !== config.jobId) {
      setActiveJob(jobId);
    }
    if (Number(clocked.totalHours) > LONG_SHIFT_HOURS) {
      const fix = await askChoice(
        tr("משמרת ארוכה מאוד"),
        tr("המשמרת נמשכה {0} שעות ({1}-{2}). אולי שכחת לסיים אותה בזמן?", Number(clocked.totalHours).toFixed(1), clocked.startTime, clocked.endTime),
        [
          { key: "ok", text: tr("זה נכון") },
          { key: "fix", text: tr("תקן שעות") },
        ],
      );
      if (fix === "fix") openEditModal(clockData.date, toSave);
    }
  };

  // Starts the shift clock. When the job already has a shift today, asks
  // first: add the new shift to it or replace it. The answer is kept with
  // the clock, so clock-out doesn't ask again (not even from the lock
  // screen's stop button), and the widget's "today" hours and target follow
  // it. The timers show the running shift only either way.
  const startClock = async (jobId) => {
    const id = jobId || config.jobId;
    const today = formatDateLocal(new Date());
    const existing = shiftsByJobRef.current?.[id]?.[today];
    let opts = {};
    if (existing && isTimedShift(existing.type) && Number(existing.totalHours) > 0) {
      const range = existing.startTime ? ` ${existing.startTime}-${existing.endTime}` : "";
      const choice = await askChoice(
        tr("כבר יש משמרת היום"),
        tr("{0}{1} ({2} ש')\nלהוסיף את המשמרת החדשה אליה, או להחליף אותה?", existing.type, range, Number(existing.totalHours).toFixed(2)),
        [
          { key: "cancel", text: tr("ביטול"), style: "cancel" },
          { key: "add", text: tr("הוסף למשמרת הקיימת") },
          { key: "replace", text: tr("החלף את הקיימת"), style: "destructive" },
        ],
      );
      if (choice === "cancel") return;
      opts = { mode: choice === "add" ? "add" : "replace" };
    }
    if (id !== config.jobId) setActiveJob(id);
    await clock.clockIn(id, opts);
  };

  // The shift alerts (N hours, daily target) run here, from the stored data
  // of the job being clocked, not inside a salary screen.
  const shiftAlerts = useShiftAlerts({ clock, fullConfig, shiftsByJob, activeJobId: config.jobId });

  useShiftShortcuts({
    ready: settingsLoaded && shiftsLoaded && clock.loaded && onboardingDone === true,
    clock,
    jobs: getJobs(fullConfig),
    activeJobId: config.jobId,
    onStart: (jobId) => startClock(jobId),
    onEnd: async ({ at = null, replace = false } = {}) => {
      const result = await clock.clockOut(at);
      if (result) handleClockShiftEnd(result, { show: true, replace });
    },
  });

  // Home screen widget: today's hours, month pay, and start/end shift
  // buttons that open the app through the same path as the quick actions.
  useWidgetSync({
    ready: settingsLoaded && shiftsLoaded && clock.loaded && onboardingDone === true,
    fullConfig,
    shiftsByJob,
    clockStart: clock.clockedIn ? clock.startTime : null,
    clockJobId: clock.jobId,
    clockMode: clock.clockedIn ? clock.mode : null,
    // A number card marked "show on the widget", for this month (not the
    // month on screen).
    getCard: () =>
      widgetCardOf(layout, buildDataContext({ config, shifts, displayDate: new Date(), getFilteredShifts, clock })),
  });
  // Tapping the widget opens the monthly summary (salarypro://open?view=stats).
  useWidgetLinks({
    ready: settingsLoaded && onboardingDone === true,
    enabledModules: config.enabledModules,
    onView: (view) => {
      setViewMode(view);
      openSalary();
    },
  });

  // Face ID / passcode lock (settings > נעילה): on launch, and when the app
  // comes back after more than a minute in the background.
  const appLockOn = !!fullConfig.appLock;
  const [locked, setLocked] = useState(true);
  const backgroundSince = useRef(null);
  // Turning the lock on in settings does not lock the app right away.
  const lockWasOn = useRef(null);
  useEffect(() => {
    if (!settingsLoaded) return;
    if (lockWasOn.current === false && appLockOn) setLocked(false);
    lockWasOn.current = appLockOn;
  }, [settingsLoaded, appLockOn]);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background") {
        backgroundSince.current = Date.now();
      } else if (state === "active" && backgroundSince.current) {
        const away = Date.now() - backgroundSince.current;
        backgroundSince.current = null;
        if (away > LOCK_AFTER_MS) setLocked(true);
      }
    });
    return () => sub.remove();
  }, []);

  // What the UI engine's blocks can use: live values by name, named
  // actions, and the app state the screen blocks draw from.
  const runAction = createActionRunner({
    goToPage: ({ page }) => {
      if (layout.pages[page]) setViewMode(page);
    },
    openAddShift: ({ date } = {}) => openAddModal(date || formatDateLocal(new Date())),
    openEditShift: ({ date }) => {
      if (shifts[date]) openEditModal(date, shifts[date]);
    },
    openSettings: ({ section } = {}) => setModals((m) => ({ ...m, settings: section || true })),
    openPayslip: () => setModals((m) => ({ ...m, payslip: true })),
    openAbout: () => setModals((m) => ({ ...m, about: true })),
    openMenu: () => setDrawerOpen(true),
    startShift: ({ jobId } = {}) => startClock(jobId),
    endShift: async () => {
      const result = await clock.clockOut();
      if (result) handleClockShiftEnd(result, { show: true });
    },
    setJob: ({ jobId }) => {
      setAllJobsView(false);
      if (jobId && jobId !== config.jobId) setActiveJob(jobId);
    },
    setMonth: ({ date }) => {
      if (date) setDisplayDate(parseDateLocal(date));
    },
    backup: () => runBackup(),
    openUrl: ({ url }) => {
      if (url) Linking.openURL(url).catch(() => {});
    },
    saveShift: ({ date, shift }) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date)) || !shift || typeof shift !== "object") {
        throw new Error("saveShift needs a YYYY-MM-DD date and a shift");
      }
      handleSaveShift(date, shift);
    },
    deleteShift: ({ date }) => {
      if (date) handleDeleteShift(date);
    },
    setSettings: ({ values }) => {
      if (values && typeof values === "object") saveConfig({ ...config, ...values });
    },
    // Phone features (src/bayit/engine/phoneActions.js).
    haptic: (args) => runPhoneAction("haptic", args).catch(() => {}),
    notify: (args) => notifyFromApp(openMiniId, args).catch(() => {}),
    share: (args) => runPhoneAction("share", args).catch(() => {}),
    print: (args) => runPhoneAction("print", args).catch((e) => Alert.alert(tr("שגיאה"), String(e?.message || e))),
    saveFile: (args) => runPhoneAction("saveFile", args).catch((e) => Alert.alert(tr("שגיאה"), String(e?.message || e))),
    pickImage: (args) => runPhoneAction("pickImage", args, { appId: openMiniId }).catch(() => {}),
    // Mini apps. setStore only means something inside one (MiniAppScreen).
    setStore: () => {},
    openMiniApp: ({ id }) => openMiniAppById(id),
    closeMiniApp: () => openMiniIdRef.current && quitApp(openMiniIdRef.current),
  });
  const engine = {
    data: buildDataContext({
      config,
      shifts,
      displayDate,
      getFilteredShifts,
      clock,
    }),
    runAction,
    app: {
      // For script safeguards: a full backup before a script changes data,
      // and putting it back (undo).
      snapshotData: () => buildBackup(fullConfig, shiftsByJob),
      restoreSnapshot: (backup) => handleRestore(backup),
      config,
      fullConfig,
      shifts,
      shiftsByJob,
      displayDate,
      setDisplayDate,
      selectedDate,
      setSelectedDate,
      lastTappedDate,
      setLastTappedDate,
      calculateEarned,
      handleDeleteShift,
      openEditModal,
      openAddModal,
      allJobsView,
      calendarMonthPanRef,
      // For apps (engine/appExtras.js): the other apps, and salary values of any month.
      miniApps: getMiniApps(fullConfig),
      salary: {
        jobs: () => getJobs(fullConfig).map((j) => ({ id: j.id, name: j.name || "", active: j.id === config.jobId })),
        month: (year, month) => {
          const m = buildDataContext({ config, shifts, displayDate: new Date(year, month - 1, 1), getFilteredShifts, clock }).month;
          return { key: m.key, label: m.label, shifts: m.shifts, stats: m.stats };
        },
      },
    },
  };

  // ---- Mini apps ----
  const miniApps = getMiniApps(fullConfig);
  const [miniManager, setMiniManager] = useState(null); // { appId? } while open
  const [miniEditId, setMiniEditId] = useState(null); // mini app whose screens are being edited
  function openMiniAppById(id) {
    const app = findMiniApp(fullConfigRef.current, id);
    if (!app) {
      if (id) Alert.alert("", tr("האפליקציה הזו לא נמצאה. אולי היא נמחקה."));
      return;
    }
    // Already open: found as it was left, unless it was opened with
    // something new to read (a share, a widget button, another app), which
    // it reads as it starts.
    if (hasLaunch(id)) setAppRuns((m) => ({ ...m, [id]: (m[id] || 0) + 1 }));
    setOpenIds((ids) => withOpened(ids, id));
    setSwitcherOpen(false);
    setOpenMiniId(id);
    noteAppOpened(id);
  }
  // Shared to בית from another app's share menu: the apps that take it, then
  // the one picked gets it (api.share.received()) and opens.
  const shareToApp = async (shares) => {
    const apps = getMiniApps(fullConfigRef.current);
    const takers = appsForShare(appIndex(apps), shares.flatMap((x) => x.items || []));
    if (!takers.length) {
      Alert.alert(tr("אין אפליקציה שמקבלת את זה"), tr("אפליקציה מקבלת דברים מתפריט השיתוף כשהיא מבקשת זאת (api.share.accept)."));
      return;
    }
    const give = async (id) => {
      for (const one of shares) await giveShareTo(id, one);
      setLaunch(id, { from: { id: "share", name: "share" }, params: null });
      openMiniAppById(id);
    };
    // Picked already in the share sheet (iPhone): straight to that app.
    const picked = pickedShareApp(shares, takers);
    if (picked || takers.length === 1) {
      give(picked || takers[0].id).catch(() => {});
      return;
    }
    Alert.alert(tr("לאיזו אפליקציה לשלוח?"), "", [
      ...takers.slice(0, 8).map((a) => ({ text: [a.emoji, a.name].filter(Boolean).join(" "), onPress: () => give(a.id).catch(() => {}) })),
      { text: tr("ביטול"), style: "cancel" },
    ]);
  };
  const saveMiniStore = (id, store) => updateFullConfig((c) => setMiniAppStore(c, id, store));
  // The mini app whose screens are open in the layout editor, and an
  // engine for its test runs.
  const editMini = miniEditId ? findMiniApp(fullConfig, miniEditId) : null;
  const editMiniLayout = editMini ? miniAppLayout(editMini, isKnownBlockType).layout : null;
  const editMiniEngine = useMiniAppEngine({
    engine,
    app: editMini,
    layout: editMiniLayout,
    store: editMini ? getMiniAppStore(fullConfig, editMini.id) : null,
    onSaveStore: (store) => editMini && saveMiniStore(editMini.id, store),
    onClose: () => {},
    pageId: null,
    setPageId: () => {},
  });
  const changeMiniApp = (id, change) =>
    updateFullConfig((c) => {
      const app = findMiniApp(c, id);
      return app ? saveMiniApp(c, { ...change(app), savedAt: Date.now() }) : null;
    });

  // Each mini app is also saved as files; files added from outside are loaded.
  const [miniFilesLoaded, setMiniFilesLoaded] = useState(false);
  useEffect(() => {
    if (!settingsLoaded || miniFilesLoaded) return;
    let live = true;
    readMiniAppFiles().then((read) => {
      if (!live) return;
      const merged = mergeFromFiles(getMiniApps(fullConfigRef.current), read, isKnownBlockType);
      if (merged) updateFullConfig((c) => ({ ...c, miniApps: merged }));
      setMiniFilesLoaded(true);
    });
    return () => {
      live = false;
    };
  }, [settingsLoaded]);
  useEffect(() => {
    if (miniFilesLoaded) writeMiniAppFiles(miniApps);
  }, [miniFilesLoaded, fullConfig.miniApps]);
  // Crash guard: if SalaryApp crashed inside an app's direct phone call last
  // time, that app's direct access is turned off and the user is told.
  useEffect(() => {
    if (!miniFilesLoaded) return;
    require("./engine/native/runtime.js")
      .lastNativeCrash()
      .then((crash) => {
        const app = crash && findMiniApp(fullConfigRef.current, crash.owner);
        if (!app) return;
        changeMiniApp(app.id, (a) => ({ ...a, permissions: { ...(a.permissions || {}), native: false } }));
        Alert.alert(
          tr("בית נסגר בגלל {0}", app.name),
          tr("זה קרה בקריאה ישירה לטלפון ({0}). הגישה הישירה של האפליקציה כובתה. אפשר להפעיל אותה שוב ב\"האפליקציות שלי\".", crash.call || ""),
        );
      });
  }, [miniFilesLoaded]);
  // Each app's database is read once, so a backup includes it.
  useEffect(() => {
    if (miniFilesLoaded) loadAllAppDbs(miniApps.map((a) => a.id));
  }, [miniFilesLoaded]);
  // Opened from a home screen icon.
  // A file opened with SalaryPro from another app (Files, Mail, a chat):
  // an app file, code, or a whole app in a .zip.
  // iPhone apps (.ipa): { importUri?, runId?, moreId? } while the screen is open.
  const [ipaScreen, setIpaScreen] = useState(null);
  // The .ipa apps, for their tiles on the home screen.
  const [ipaList, setIpaList] = useState([]);
  useEffect(() => {
    loadIpaApps().then(setIpaList).catch(() => {});
  }, []);
  // A tile or a phone home screen icon: an installed app opens straight
  // away (בית restarts into it); anything else goes through the .ipa screen.
  const openIpaApp = async (app) => {
    try {
      const st = appStatus(app, await installedCode());
      if (st === "ready") return await launchApp(app);
    } catch (e) {
      // falls back to the screen, which explains
    }
    setIpaScreen({ runId: app.id });
  };
  // The phone home screen icon: an .ipa app's own icon picture.
  const addToHomeFor = async (id) => {
    let icon = null;
    if (String(id).startsWith("ipa-")) {
      const a = ipaList.find((x) => `ipa-${x.id}` === id);
      if (a?.icon) icon = await IpaFS.readAsStringAsync(absUri(a.icon), { encoding: IpaFS.EncodingType.Base64 }).catch(() => null);
    }
    setHomeSheet({ id, auto: true, icon });
  };
  const ipaTiles = ipaList.map((a) => ({ ...a, iconUri: a.icon ? `${absUri(a.icon)}?v=${a.iconStamp || 0}` : null }));
  // An .ipa that didn't start after "open": say why, once.
  useEffect(() => {
    lastLaunchError()
      .then((e) => e && Alert.alert(tr("האפליקציה לא נפתחה"), tr("{0} חזר במקום. הסיבה: {1}", appName(), e)))
      .catch(() => {});
  }, []);
  const openOutsideFile = async (url) => {
    if (/\.ipa(\?|$)/i.test(String(url))) {
      setIpaScreen({ importUri: copyOpenedFile(url) });
      return;
    }
    try {
      const picked = await readOutsideFile(copyOpenedFile(url));
      const { apps: added, modules, problems } = importPicked([picked]);
      if (added.length) {
        updateFullConfig((c) => added.reduce((acc, a) => saveMiniApp(acc, a), c));
        setOpenMiniId(null);
        setMiniManager({ appId: added[0].id });
      }
      const lines = [];
      if (added.length) lines.push(added.length === 1 ? tr("נטענה האפליקציה {0}", added[0].name) : tr("נטענו {0} אפליקציות", added.length));
      if (modules.length) lines.push(tr("קובצי קוד נטענים לתוך אפליקציה. פתחו קודם אפליקציה, או צרפו App.jsx."));
      lines.push(...problems);
      if (!added.length && !lines.length) lines.push(tr("לא נמצאה אפליקציה בקבצים"));
      if (lines.length) Alert.alert(picked.name || "", lines.join("\n"));
    } catch (e) {
      Alert.alert("", tr("הקובץ לא נקרא"));
    }
  };
  // Open straight into an app at launch, when the user chose one (long-press
  // on its tile on the home screen).
  const startAppApplied = useRef({ salary: false, app: false });
  useEffect(() => {
    const start = fullConfig.startApp;
    const done = startAppApplied.current;
    if (settingsLoaded && !done.salary) {
      done.salary = true;
      if (start === SALARY_APP_ID) setHomeOpen(false);
    }
    if (miniFilesLoaded && !done.app) {
      done.app = true;
      if (start && start !== SALARY_APP_ID && findMiniApp(fullConfigRef.current, start)) openMiniAppById(start);
    }
  }, [settingsLoaded, miniFilesLoaded]);

  // Notifications from an app (scripts' notify): with the app's own name
  // and picture, once the user allowed them for that app (asked once).
  const askingNotify = useRef({});
  function notifyFromApp(id, args = {}) {
    const app = id ? findMiniApp(fullConfigRef.current, id) : null;
    if (!app) return runPhoneAction("notify", args);
    const send = () => {
      const s = Math.round(Math.max(0, Math.min(Number(args.inSeconds) || 0, 60 * 60 * 24 * 365)));
      const on = { ...app, permissions: { ...(app.permissions || {}), notifications: true } };
      return scheduleAppNotification(on, args, s >= 1 ? { type: "timeInterval", seconds: s, repeats: false } : null);
    };
    if (notificationsAllowed(app)) return send();
    if (app.permissions?.notifications === false) return Promise.resolve(null);
    if (!askingNotify.current[id]) {
      askingNotify.current[id] = new Promise((resolve) => {
        const { title, body } = askNotificationsText(app.name);
        const done = (ok) => {
          delete askingNotify.current[id];
          changeMiniApp(id, (a) => ({ ...a, permissions: { ...(a.permissions || {}), notifications: ok } }));
          resolve(ok);
        };
        Alert.alert(title, body, [
          { text: tr("לא לאפשר"), style: "cancel", onPress: () => done(false) },
          { text: tr("לאפשר"), onPress: () => done(true) },
        ]);
      });
    }
    return askingNotify.current[id].then((ok) => (ok ? send() : null));
  }
  // A notification from an app shows only while its notifications are on.
  useEffect(() => {
    setNotificationFilter((n) => mayShowNotification(n, getMiniApps(fullConfigRef.current)));
    return () => setNotificationFilter(null);
  }, []);

  // ---- Phone home screen icons for the apps ----
  // The first time an app is opened from בית's home screen, בית asks once
  // whether to add it to the phone's home screen. Long-press on a tile and
  // בית's settings add it any time. fullConfig.homeScreenAsked / homeScreenAdded
  // are { [appId]: true }; a user-built app also keeps app.homeIconAdded.
  const [homeSheet, setHomeSheet] = useState(null); // { id, auto } while open
  const [bayitSettings, setBayitSettings] = useState(false);
  const homeAskedNow = useRef({});
  const isOnHomeScreen = (id, c = fullConfigRef.current) =>
    !!c.homeScreenAdded?.[id] || (id !== SALARY_APP_ID && !!findMiniApp(c, id)?.homeIconAdded);
  const markOnHomeScreen = (id) =>
    updateFullConfig((c) =>
      c.homeScreenAdded?.[id] ? null : { ...c, homeScreenAdded: { ...(c.homeScreenAdded || {}), [id]: true } },
    );
  const homeAppOf = (id) => {
    if (id === SALARY_APP_ID) return { id, name: tr("שכר"), color: "#1E5AA8" };
    if (String(id).startsWith("ipa-")) {
      const a = ipaList.find((x) => `ipa-${x.id}` === id);
      return a ? { id, name: a.name, color: "#111111", emoji: "📱" } : null;
    }
    return findMiniApp(fullConfigRef.current, id);
  };
  const askAddToHomeOnce = (id) => {
    const c = fullConfigRef.current;
    if (homeAskedNow.current[id] || c.homeScreenAsked?.[id] || isOnHomeScreen(id, c)) return;
    const app = homeAppOf(id);
    if (!app) return;
    homeAskedNow.current[id] = true;
    updateFullConfig((x) => ({ ...x, homeScreenAsked: { ...(x.homeScreenAsked || {}), [id]: true } }));
    const name = app.name || tr("אפליקציה");
    // After the app has come up, so the question is asked over it.
    setTimeout(() => {
      Alert.alert(tr("להוסיף את {0} למסך הבית?", name), tr("אייקון במסך הבית של הטלפון יפתח את {0} ישר.", name), [
        { text: tr("לא עכשיו"), style: "cancel" },
        { text: tr("הוספה למסך הבית"), onPress: () => setHomeSheet({ id, auto: true }) },
      ]);
    }, 450);
  };
  const homeSheetApp = homeSheet ? homeAppOf(homeSheet.id) : null;
  const onHomeIconAdded = (id, iconB64) => {
    markOnHomeScreen(id);
    if (id === SALARY_APP_ID) return;
    const a = findMiniApp(fullConfigRef.current, id);
    if (!a) return;
    // The same picture on its notifications, unless a photo was chosen for them.
    const usePic = iconB64 && a.notifyPicture !== "photo";
    if (usePic) saveAppNotificationIcon(id, iconB64).catch(() => {});
    changeMiniApp(id, (x) => ({ ...x, homeIconAdded: true, ...(usePic ? { notifyPicture: "home" } : {}) }));
  };

  useMiniAppLinks({
    ready: settingsLoaded && miniFilesLoaded && onboardingDone === true,
    onOpen: (id, opts) => {
      // An .ipa app's home screen icon (salarypro://app?id=ipa-<id>).
      if (String(id).startsWith("ipa-")) {
        markOnHomeScreen(id);
        const ipaId = String(id).slice(4);
        loadIpaApps().then((list) => {
          const app = list.find((a) => a.id === ipaId);
          if (app) openIpaApp(app);
        });
        return;
      }
      // The salary app's own home screen icon (salarypro://app?id=salary).
      if (id === SALARY_APP_ID) {
        if (!opts?.action) markOnHomeScreen(id);
        openSalary();
        return;
      }
      // A button on the app's widget: the app reads it with api.widget.action().
      if (opts?.action) setLaunch(id, { from: { id: "widget", name: "widget" }, params: { action: opts.action } });
      openMiniAppById(id);
    },
    onFile: openOutsideFile,
    onShare: shareToApp,
  });

  // Search, Siri / Shortcuts, the long-press menu of בית's icon, widget list
  // entries and the icon badge: the phone's own places for every app.
  useAppSystem({ ready: settingsLoaded && miniFilesLoaded, fullConfig });

  // The "אפליקציות בית" widget: every app's own widget, kept up to date by בית.
  useAppWidgets({ ready: settingsLoaded && miniFilesLoaded, fullConfig, ipaApps: ipaList, iconUri: absUri });

  // The salary tile's line on the home screen: this month's net so far.
  const salaryNote = () => {
    try {
      const net = buildDataContext({ config, shifts, displayDate: new Date(), getFilteredShifts, clock }).month.net;
      return net ? `₪${Math.round(net).toLocaleString()}` : null;
    } catch (e) {
      return null;
    }
  };

  // Show loading spinner while checking AsyncStorage
  // While starting: the splash of the app being opened from its icon, or
  // בית's own when it was opened by itself.
  const splashFor = (id) =>
    id === SALARY_APP_ID ? (
      <AppSplash icon={SALARY_ICON_URI} />
    ) : id ? (
      <AppSplash app={findMiniApp(fullConfig, id) || { id }} />
    ) : (
      <AppSplash icon={`data:image/png;base64,${APP_ICON_BASE64}`} />
    );
  if (onboardingDone === null || !settingsLoaded || launchLink === undefined) {
    return <View style={{ flex: 1, backgroundColor: T.bg }}>{launchLink === undefined ? null : splashFor(launchLink)}</View>;
  }

  // Show onboarding on first launch: the sandbox version unless safe mode
  // or a switch says otherwise (Settings can also show it as a preview).
  if (onboardingDone === false) {
    const Onboarding = usesSandboxScreen(fullConfig, "onboarding") ? SandboxOnboardingScreen : OnboardingScreen;
    return (
      <SafeAreaProvider key={themeName + language}>
        <StatusBar style={T.statusBar} />
        {/* The sandbox version runs in the same script host as the app. */}
        <GestureHandlerRootView style={styles.root}>
          <ScriptHostProvider>
            <Onboarding
              language={language}
              onLanguageChange={(lang) => saveFullConfig({ ...fullConfig, language: lang })}
              onComplete={handleOnboardingComplete}
              onRestore={(data) => {
                // preview only — actual restore happens in handleOnboardingComplete
              }}
            />
          </ScriptHostProvider>
        </GestureHandlerRootView>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <GestureHandlerRootView style={styles.root}>
        <ScriptHostProvider>
        <ScriptTriggers
          useHost={useScriptHost}
          fireRef={scriptEvents}
          getState={() => ({ layout, engine, run: runScriptWith })}
          ready={settingsLoaded && shiftsLoaded && safeMode.ready && !safeMode.safeMode && clock.loaded && onboardingDone === true}
          clockedIn={clock.clockedIn}
          monthKey={formatDateLocal(new Date()).slice(0, 7)}
        />
        <BottomSheetModalProvider>
          {/* Not flattened away (Android), so the floating tab bar's zIndex
              stays inside this view and the bottom sheets draw above it. */}
          <SafeAreaView ref={salaryViewRef} style={styles.container} collapsable={false}>
            <StatusBar style={T.statusBar} />

            <Header
              viewMode={viewMode}
              title={currentPage?.title}
              setViewMode={setViewMode}
              onOpenMenu={() => setDrawerOpen(true)}
              onHome={() => leaveSalary(false)}
              onHomeLongPress={() => leaveSalary(true)}
            />

            <JobSwitcher
              jobs={getJobs(fullConfig)}
              activeJobId={config.jobId}
              onSelect={(id) => {
                setAllJobsView(false);
                if (id !== config.jobId) setActiveJob(id);
              }}
              showAll={!!currentPage?.allJobsChip}
              allSelected={allJobsView}
              onSelectAll={() => setAllJobsView(true)}
            />

            <ShiftClockBar
              clock={clock}
              onShiftEnd={handleClockShiftEnd}
              onStart={startClock}
              config={config}
              alerts={shiftAlerts}
            />

            {/* A swipe changes the tab; the page itself doesn't follow the finger. */}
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
                {safeMode.safeMode ? (
                  <SafeModeBanner
                    canUndo={layoutHistory.entries.length > 0}
                    onUndo={() => {
                      undoLayout();
                      safeMode.leave();
                    }}
                    onRetry={safeMode.leave}
                    onUseDefault={() => {
                      // Default layout and the old salary screens, in one
                      // save (a switch in Settings turns a screen back on).
                      if (fullConfig.uiLayout) layoutHistory.push(fullConfig.uiLayout);
                      const { uiLayout, ...rest } = fullConfig;
                      saveFullConfig({ ...rest, sandboxScreens: allSandboxScreensOff() });
                      safeMode.leave();
                    }}
                  />
                ) : null}
                <EngineContext.Provider value={engine}>
                  <PageView page={currentPage} />
                </EngineContext.Provider>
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
              onThemeChange={(mode) =>
                // Applied and stored as soon as it is picked, not on save.
                saveFullConfig({ ...fullConfig, themeMode: mode })
              }
              onLanguageChange={(lang) =>
                saveFullConfig({ ...fullConfig, language: lang })
              }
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

            {/* A mini app open full screen has its own button and tabs. */}
            {!openMini ? (
              <>
                <FloatingButton
                  isVisible={!!currentPage?.fab}
                  onPress={() => runAction(currentPage?.fab)}
                />

                <BottomTabs
                  viewMode={viewMode}
                  setViewMode={setViewMode}
                  tabs={tabPages}
                />
              </>
            ) : null}

            <SideDrawer
              isOpen={drawerOpen}
              onClose={() => setDrawerOpen(false)}
              config={config}
              monthShifts={getFilteredShifts(displayDate)}
              displayDate={displayDate}
              jobs={getJobs(fullConfig)}
              activeJobId={config.jobId}
              onSelectJob={(id) => {
                setDrawerOpen(false);
                setAllJobsView(false);
                setActiveJob(id);
              }}
              onAction={(type) => {
                setDrawerOpen(false);
                if (type.startsWith("settings")) {
                  // "settings:<section>" opens the settings at that part.
                  const section = type.split(":")[1] || true;
                  setModals((m) => ({ ...m, settings: section }));
                } else if (type === "month") {
                  setAllJobsView(false);
                  setViewMode("stats");
                } else if (type === "restore") {
                  pickAndRestoreBackup(handleRestore);
                } else if (type === "payslip") {
                  setModals((m) => ({ ...m, payslip: true }));
                } else if (type === "whatsapp") {
                  // The salary month on screen, like the rest of the app.
                  const monthShifts = getFilteredShifts(displayDate);
                  const stats = calculateNetSalary(
                    monthShifts,
                    config,
                    monthKeyOf(displayDate),
                  );
                  const monthLabel = formatMonthLabel(
                    displayDate.getMonth(),
                    displayDate.getFullYear(),
                  );
                  let msg = tr("*דוח שכר ל-{0}* - {1}{2}\n\n", config.userName, monthLabel, config.hasMultipleJobs ? ` (${config.jobName})` : "");
                  monthShifts.forEach((s) => {
                    msg += tr("• {0}: {1} ({2} שעות)\n", s.date, s.type, s.totalHours);
                  });
                  msg += tr("\n*סיכום:*\nברוטו: ₪{0}\nנטו משוער: *₪{1}*", Math.round(stats.gross).toLocaleString(), Math.round(stats.net).toLocaleString());
                  Linking.openURL(
                    `whatsapp://send?text=${encodeURIComponent(msg)}`,
                  ).catch(() => Alert.alert(tr("שגיאה"), tr("ודא ש-WhatsApp מותקן")));
                } else if (type === "backup") {
                  runBackup();
                } else if (type === "reset") {
                  // Clears only the salary month on screen, of the job on
                  // screen. Other months and jobs stay.
                  const monthDates = getFilteredShifts(displayDate).map((s) => s.date);
                  const monthLabel = formatMonthLabel(
                    displayDate.getMonth(),
                    displayDate.getFullYear(),
                  );
                  if (!monthDates.length) {
                    Alert.alert(tr("איפוס החודש"), tr("אין משמרות ב{0}.", monthLabel));
                    return;
                  }
                  Alert.alert(
                    tr("איפוס החודש"),
                    tr("למחוק את {0} המשמרות של {1}{2}? חודשים אחרים לא ישתנו. אי אפשר לבטל את המחיקה.", monthDates.length, monthLabel, config.hasMultipleJobs ? tr(" ב{0}", config.jobName) : ""),
                    [
                      { text: tr("ביטול"), style: "cancel" },
                      {
                        text: tr("גבה ואז מחק"),
                        onPress: async () => {
                          let saved = false;
                          try {
                            saved = await backupData(backupPayload());
                          } catch {}
                          if (!saved) {
                            Alert.alert(tr("שגיאה"), tr("הגיבוי נכשל, לא נמחק דבר"));
                            return;
                          }
                          deleteShifts(monthDates);
                        },
                      },
                      {
                        text: tr("מחק"),
                        style: "destructive",
                        onPress: () => deleteShifts(monthDates),
                      },
                    ],
                  );
                } else if (type === "editLayout") {
                  setLayoutEditorOpen(true);
                } else if (type === "miniApps") {
                  setMiniManager({});
                } else if (type === "info") {
                  setModals((m) => ({ ...m, about: true }));
                }
              }}
            />
            <LayoutEditor
              visible={layoutEditorOpen}
              onClose={(editedPageId) => {
                setLayoutEditorOpen(false);
                // Show the page that was being edited.
                if (layout.pages[editedPageId] && (config.enabledModules || {})[editedPageId] !== false) {
                  setViewMode(editedPageId);
                }
              }}
              onPageDeleted={(id) => {
                if (id === viewMode) setViewMode(layout.tabs.find((t) => t !== id) || "calendar");
              }}
              layout={layout}
              currentPageId={viewMode}
              data={engine.data}
              engine={engine}
              enabledModules={config.enabledModules}
              onChangeLayout={changeLayout}
              onResetAll={() => changeLayout(null)}
              history={layoutHistory.entries}
              onUndo={undoLayout}
              onRestoreVersion={restoreLayoutVersion}
              customFields={getCustomFields(fullConfig)}
              onChangeCustomFields={(list) => saveFullConfig({ ...fullConfig, customFields: list })}
              onToggleTab={(pageId, shown) => {
                const modules = { ...(fullConfig.enabledModules || {}), [pageId]: shown };
                saveFullConfig({ ...fullConfig, enabledModules: modules });
                if (!shown && pageId === viewMode) {
                  const next = layout.tabs.find((id) => id !== pageId && modules[id] !== false);
                  if (next) setViewMode(next);
                }
              }}
            />
            {homeOpen && linkApp && !openMini ? (
              // Opening an app from its own icon: its splash, not בית's home.
              <View style={[StyleSheet.absoluteFill, { zIndex: 1400, elevation: 14 }]}>{splashFor(linkApp)}</View>
            ) : null}
            {homeOpen && !linkApp ? (
              <Launcher
                apps={miniApps}
                startApp={fullConfig.startApp || null}
                salaryNote={salaryNote()}
                clockedIn={clock.clockedIn}
                onOpenSalary={() => {
                  openSalary();
                  askAddToHomeOnce(SALARY_APP_ID);
                }}
                onOpenApp={(id) => {
                  openMiniAppById(id);
                  askAddToHomeOnce(id);
                }}
                onManageApps={() => setMiniManager({})}
                openCount={openIds.length}
                onOpenSwitcher={() => setSwitcherOpen(true)}
                // בית's own settings; the salary app's settings are inside it.
                onOpenSettings={() => setBayitSettings(true)}
                onAddToHome={(id) => addToHomeFor(id)}
                ipaApps={ipaTiles}
                onOpenIpaApp={openIpaApp}
                onIpaMore={(app) => setIpaScreen({ moreId: app.id })}
                onSetStartApp={(id) =>
                  updateFullConfig((c) => {
                    const { startApp, ...rest } = c;
                    return id ? { ...rest, startApp: id } : rest;
                  })
                }
              />
            ) : null}
            {/* Every open app the user built; only the one on screen shows. */}
            {openIds.map((id) => {
              if (id === SALARY_APP_ID) return null;
              const app = findMiniApp(fullConfig, id);
              if (!app) return null;
              return (
                <RunningApp
                  key={`${id}:${appRuns[id] || 0}`}
                  app={app}
                  engine={engine}
                  store={getMiniAppStore(fullConfig, id)}
                  active={openMiniId === id}
                  onSaveStore={(store) => saveMiniStore(id, store)}
                  onChangeApp={(change) => changeMiniApp(id, change)}
                  onHome={closeMini}
                  onQuit={() => quitApp(id)}
                  onEdit={() => {
                    quitApp(id);
                    setMiniManager({ appId: id });
                  }}
                  onSwitcher={() => setSwitcherOpen(true)}
                  onSnap={(uri) => setAppSnaps((m) => ({ ...m, [id]: uri }))}
                />
              );
            })}
            <AppSwitcher
              visible={switcherOpen}
              items={openIds
                .slice()
                .reverse()
                .map((id) => {
                  if (id === SALARY_APP_ID) return { id, name: tr("שכר"), iconUri: SALARY_ICON_URI, snap: appSnaps[id], note: salaryNote() };
                  const app = findMiniApp(fullConfig, id);
                  return app ? { id, name: app.name || tr("אפליקציה"), emoji: app.emoji, color: app.color, snap: appSnaps[id] } : null;
                })
                .filter(Boolean)}
              onOpen={(id) => (id === SALARY_APP_ID ? openSalary() : openMiniAppById(id))}
              onCloseApp={quitApp}
              onCloseAll={() => {
                [...openIds].forEach(quitApp);
                setSwitcherOpen(false);
              }}
              onDismiss={() => setSwitcherOpen(false)}
              onHome={() => {
                setSwitcherOpen(false);
                closeMini();
              }}
            />
            <NotifyIconKeeper apps={miniApps} />
            <BayitSettings
              visible={bayitSettings}
              onClose={() => setBayitSettings(false)}
              fullConfig={fullConfig}
              apps={miniApps}
              onChange={(key, value) =>
                updateFullConfig((c) => {
                  if (key === "startApp") {
                    const { startApp, ...rest } = c;
                    return value ? { ...rest, startApp: value } : rest;
                  }
                  return { ...c, [key]: value };
                })
              }
              isOnHome={(id) => isOnHomeScreen(id, fullConfig)}
              onAddToHome={(id) => {
                // One sheet at a time: this one closes first.
                setBayitSettings(false);
                setTimeout(() => setHomeSheet({ id, auto: true }), 450);
              }}
              onOpenSalarySettings={() => {
                setBayitSettings(false);
                openSalary();
                setTimeout(() => setModals((m) => ({ ...m, settings: true })), 450);
              }}
              onManageApps={() => {
                setBayitSettings(false);
                setTimeout(() => setMiniManager({}), 450);
              }}
              onOpenIpa={() => {
                setBayitSettings(false);
                setTimeout(() => setIpaScreen({}), 450);
              }}
            />
            <IpaApps
              visible={!!ipaScreen}
              importUri={ipaScreen?.importUri}
              onImported={() => setIpaScreen((s) => (s ? { ...s, importUri: null } : s))}
              runId={ipaScreen?.runId}
              moreId={ipaScreen?.moreId}
              onRan={() => setIpaScreen((s) => (s ? { ...s, runId: null, moreId: null } : s))}
              onChanged={setIpaList}
              onAddToHome={(app) => {
                setIpaScreen(null);
                setTimeout(() => addToHomeFor(`ipa-${app.id}`), 450);
              }}
              onClose={() => setIpaScreen(null)}
            />
            {homeSheet && homeSheetApp ? (
              <HomeScreenSheet
                key={homeSheet.id}
                app={homeSheetApp}
                visible
                autoAdd={homeSheet.auto}
                fixedIcon={homeSheet.id === SALARY_APP_ID ? SALARY_ICON_BASE64 : homeSheet.icon || undefined}
                onClose={() => setHomeSheet(null)}
                onAdded={(iconB64) => onHomeIconAdded(homeSheet.id, iconB64)}
              />
            ) : null}
            <MiniAppsManager
              visible={!!miniManager}
              initialAppId={miniManager?.appId}
              apps={miniApps}
              stores={fullConfig.miniAppData || {}}
              onClose={() => setMiniManager(null)}
              onSaveApp={(app) => updateFullConfig((c) => saveMiniApp(c, app))}
              onAddApps={(apps) => updateFullConfig((c) => apps.reduce((acc, a) => saveMiniApp(acc, a), c))}
              onDeleteApp={(id) => {
                const app = miniApps.find((a) => a.id === id);
                quitApp(id);
                updateFullConfig((c) => removeMiniApp(c, id));
                deleteAppFiles(app || { id });
              }}
              onClearStore={(id) => updateFullConfig((c) => setMiniAppStore(c, id, {}))}
              onOpenApp={(id) => {
                setMiniManager(null);
                openMiniAppById(id);
              }}
              onEditScreens={(id) => {
                setMiniManager(null);
                setMiniEditId(id);
              }}
            />
            {editMini && editMiniLayout ? (
              <LayoutEditor
                visible={!!editMini}
                title={tr("המסכים של {0}", editMini.name)}
                onClose={() => {
                  const id = editMini.id;
                  setMiniEditId(null);
                  setMiniManager({ appId: id });
                }}
                layout={editMiniLayout}
                currentPageId={editMiniLayout.tabs[0]}
                data={editMiniEngine?.data || engine.data}
                engine={editMiniEngine || engine}
                enabledModules={editMini.tabsShown || {}}
                onChangeLayout={(next) => changeMiniApp(editMini.id, (a) => ({ ...a, layout: next }))}
                onResetAll={() =>
                  changeMiniApp(editMini.id, (a) => ({ ...a, layout: createMiniApp({ name: a.name }).layout, tabsShown: {} }))
                }
                onToggleTab={(pageId, shown) =>
                  changeMiniApp(editMini.id, (a) => ({ ...a, tabsShown: { ...(a.tabsShown || {}), [pageId]: shown } }))
                }
              />
            ) : null}
          </SafeAreaView>
        </BottomSheetModalProvider>
        </ScriptHostProvider>
        {appLockOn && locked && (
          <AuthScreen isEnabled onAuthenticated={() => setLocked(false)} />
        )}
      </GestureHandlerRootView>
    </SafeAreaProvider>
  );
}

const styles = themedStyles(() => StyleSheet.create({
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
}));
