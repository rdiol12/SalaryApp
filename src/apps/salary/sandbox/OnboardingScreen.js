/**
 * The first-launch welcome, running in the sandbox (plan phase 4). The main
 * app keeps the answers (onboardingForm.js), reads a backup file when asked,
 * and builds the first config with the same rules as the old screen.
 *
 * preview: opened from Settings to look at it. Nothing is saved or
 * restored, and the last button closes it.
 */
import React, { useRef, useState } from "react";
import { View, Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as DocumentPicker from "expo-document-picker";
import { darkTheme as T, getThemeName } from "../../../shared/theme.js";
import { t, getLanguage } from "../../../shared/i18n";
import { ReactAppBlock } from "../../../bayit/engine/blocks/reactApp.js";
import { parseBackup, BackupError } from "../utils/backup.js";
import { SALARY_SCREENS } from "./screens.generated.js";
import { newOnboardingDraft, applyOnboardingOp, onboardingConfig, onboardingScreenData } from "./onboardingForm.js";

const NO_ENGINE = { app: {}, data: {}, runAction() {} };

/** Pick a backup file and read it; null when the picker was closed. */
async function pickBackup() {
  const result = await DocumentPicker.getDocumentAsync({
    type: ["application/json", "public.json", "text/plain", "*/*"],
    copyToCacheDirectory: true,
  });
  if (result.canceled || !result.assets || result.assets.length === 0) return null;
  const response = await fetch(result.assets[0].uri);
  return parseBackup(await response.text());
}

export default function SandboxOnboardingScreen({ onComplete, onRestore, language, onLanguageChange, preview = false, onClose }) {
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState(newOnboardingDraft);
  const [restoring, setRestoring] = useState(false);
  const restored = useRef(null);
  const live = useRef({});
  live.current = { draft, language, onComplete, onRestore, onLanguageChange, onClose, preview };

  const restore = async () => {
    setRestoring(true);
    try {
      const data = await pickBackup();
      if (data) {
        if (!live.current.preview) {
          restored.current = data;
          live.current.onRestore?.(data);
        }
        setDraft((d) => applyOnboardingOp(d, { op: "restored" }));
      }
    } catch (e) {
      alert(e instanceof BackupError ? e.message : t("שגיאה בקריאת הקובץ: ") + e.message);
    } finally {
      setRestoring(false);
    }
  };

  const onAction = (spec) => {
    const L = live.current;
    switch (spec.action) {
      case "onboarding":
        setDraft((d) => applyOnboardingOp(d, spec.args || {}));
        return true;
      case "onboardingLanguage":
        // A preview leaves the app's language as it is.
        if (!L.preview) L.onLanguageChange?.(spec.args?.language === "en" ? "en" : "he");
        return true;
      case "onboardingRestore":
        restore();
        return true;
      case "onboardingFinish":
        if (L.preview) L.onClose?.();
        else L.onComplete?.(onboardingConfig(L.draft, L.language), restored.current);
        return true;
      default:
        return false;
    }
  };

  // Words and colors follow the language and theme.
  void getThemeName();
  void getLanguage();
  const screen = onboardingScreenData({ draft, language, restoring, preview, theme: T });
  // The whole screen; the safe area stays the screen's own color.
  return (
    <View style={{ flex: 1, backgroundColor: T.cardBg, paddingTop: preview ? 0 : insets.top, paddingBottom: Platform.OS === "ios" ? insets.bottom : 0 }}>
      <ReactAppBlock code={SALARY_SCREENS.onboarding} height={0} engine={NO_ENGINE} data={{ screen }} builtIn onAction={onAction} />
    </View>
  );
}
