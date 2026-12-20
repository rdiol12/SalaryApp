/**
 * The settings sheet, running in the sandbox (plan phase 4). The main app
 * keeps the draft and its rules (settingsForm.js) and does what only it can:
 * Face ID before turning on the lock, the notification permission, backups
 * and restore, and asking before a job is deleted.
 */
import React, { useEffect, useRef, useState } from "react";
import { View, Alert, AppState, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getThemeName } from "../../../shared/theme.js";
import { t, getLanguage } from "../../../shared/i18n";
import {
  ensureNotificationPermission,
  getNotificationStatus,
  requestNotificationPermission,
} from "../../../shared/notifications.js";
import { ReactAppBlock } from "../../../bayit/engine/blocks/reactApp.js";
import { backupData } from "../utils/exportUtils.js";
import { LAST_BACKUP_KEY } from "../utils/backup.js";
import { getJobs } from "../utils/jobs.js";
import { pickAndRestoreBackup } from "../components/settings/DataManagement.js";
import { confirmAppLock } from "../components/settings/SettingsAppLock.js";
import { SALARY_SCREENS } from "./screens.generated.js";
import { newSettingsDraft, applySettingsOp, settingsChecks, settingsScreenData } from "./settingsForm.js";

const NO_ENGINE = { app: {}, data: {}, runAction() {} };

export default function SandboxSettingsSheet({
  visible,
  fullConfig,
  onSave,
  onClose,
  shiftsByJob,
  displayDate,
  onRestore,
  backupPayload,
  initialSection,
  onThemeChange,
  onLanguageChange,
  onPreviewOnboarding,
}) {
  const [draft, setDraft] = useState(() => newSettingsDraft(fullConfig));
  const [openKey, setOpenKey] = useState(0);
  const [notifyStatus, setNotifyStatus] = useState(null);
  const [lastBackupAt, setLastBackupAt] = useState(null);
  const live = useRef({});
  live.current = { draft, fullConfig, displayDate, onSave, onClose, onThemeChange, onLanguageChange, backupPayload, onRestore, onPreviewOnboarding };

  const loadLastBackup = () =>
    AsyncStorage.getItem(LAST_BACKUP_KEY)
      .then((v) => setLastBackupAt(Number(v) || null))
      .catch(() => {});
  const loadNotify = () => getNotificationStatus().then(setNotifyStatus).catch(() => {});

  // Start from the saved config each time the sheet opens. Not when the
  // saved config changes while open: picking a theme saves it at once, and
  // that must not wipe the other edits not saved yet.
  useEffect(() => {
    if (!visible) return undefined;
    setDraft(newSettingsDraft(live.current.fullConfig));
    setOpenKey((k) => k + 1);
    loadLastBackup();
    loadNotify();
    // Coming back from the phone's Settings may have changed it.
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") loadNotify();
    });
    return () => sub.remove();
  }, [visible]);

  const change = (spec) => {
    const L = live.current;
    setDraft((prev) => applySettingsOp(prev, spec, { displayDate: L.displayDate }));
    // The theme and language switch as soon as they are picked.
    if (spec.op === "field" && spec.key === "themeMode") L.onThemeChange?.(spec.value);
    if (spec.op === "field" && spec.key === "language") L.onLanguageChange?.(spec.value);
    // Ask right away, not only when the first reminder is due.
    if (spec.ask) ensureNotificationPermission();
  };

  const removeJob = (id) => {
    const job = getJobs(live.current.draft.full).find((j) => j.id === id);
    if (!job) return;
    Alert.alert(
      t("מחיקת עבודה"),
      t("למחוק את \"{0}\"? כל המשמרות של העבודה הזו יימחקו כשתשמור.", job.name),
      [
        { text: t("ביטול"), style: "cancel" },
        { text: t("מחק"), style: "destructive", onPress: () => change({ op: "jobRemove", id }) },
      ],
    );
  };

  const native = async (args) => {
    const L = live.current;
    switch (args.what) {
      case "appLock":
        if (!args.value) change({ op: "field", key: "appLock", value: false });
        else if (await confirmAppLock()) change({ op: "field", key: "appLock", value: true });
        return;
      case "removeJob":
        removeJob(args.id);
        return;
      case "notify":
        setNotifyStatus(await requestNotificationPermission());
        return;
      case "backup":
        try {
          // Config with every job, plus the shifts of each job.
          await backupData(L.backupPayload());
          loadLastBackup();
        } catch (e) {
          Alert.alert(t("שגיאה"), t("הגיבוי נכשל"));
        }
        return;
      case "restore":
        pickAndRestoreBackup(L.onRestore);
        return;
      case "previewOnboarding":
        L.onPreviewOnboarding?.();
        return;
      default:
    }
  };

  const onAction = (spec) => {
    const L = live.current;
    switch (spec.action) {
      case "settings":
        change(spec.args || {});
        return true;
      case "settingsNative":
        native(spec.args || {});
        return true;
      case "settingsSave":
        if (settingsChecks(L.draft).canSave) L.onSave?.(L.draft.full);
        return true;
      case "settingsClose":
        L.onClose?.();
        return true;
      default:
        return false;
    }
  };

  // Words and colors follow the language and theme.
  void getThemeName();
  void getLanguage();
  const screen = settingsScreenData({
    visible,
    openKey,
    draft,
    section: initialSection || null,
    shiftsByJob,
    displayDate,
    notifyStatus,
    lastBackupAt,
    liveActivity: Platform.OS === "ios",
  });

  return (
    <View style={{ position: "absolute", width: 1, height: 1, left: 0, top: 0 }}>
      <ReactAppBlock code={SALARY_SCREENS.settings} height={1} engine={NO_ENGINE} data={{ screen }} builtIn onAction={onAction} />
    </View>
  );
}
