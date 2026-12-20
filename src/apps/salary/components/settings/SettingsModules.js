import React from "react";
import { View, StyleSheet, Switch, TouchableOpacity } from "react-native";
import Text from "../../../../shared/i18n/Text";
import Ionicons from "../../../../shared/i18n/Ionicons";
import { darkTheme as T, themedStyles, flip } from "../../../../shared/theme.js";
import { t as tr, isRTL } from "../../../../shared/i18n";
import { SANDBOX_SCREENS } from "../../sandbox/SandboxScreens.js";
import { sandboxScreenOn } from "../../sandbox/sandboxScreenList.js";

const MODULES = [
  { key: "calendar", label: "לוח שנה", icon: "calendar-outline" },
  { key: "list", label: "רשימת משמרות", icon: "list-outline" },
  { key: "stats", label: "סטטיסטיקות חודשיות", icon: "bar-chart-outline" },
  { key: "yearly", label: "סטטיסטיקות שנתיות", icon: "trophy-outline" },
];

const THEMES = [
  { key: "system", label: "לפי הטלפון", icon: "phone-portrait-outline" },
  { key: "light", label: "בהיר", icon: "sunny-outline" },
  { key: "dark", label: "כהה", icon: "moon-outline" },
];

// Each language's name is written in that language, so it can be found
// whichever one the app is in.
const LANGS = [
  { key: "he", label: "עברית" },
  { key: "en", label: "English" },
];

const VIEWS = [
  { key: "calendar", label: "לוח שנה", icon: "calendar-outline" },
  { key: "list", label: "רשימה", icon: "list-outline" },
  { key: "stats", label: "חודשי", icon: "bar-chart-outline" },
  { key: "yearly", label: "שנתי", icon: "trophy-outline" },
];

export default function SettingsModules({ config, onChange, onPreviewOnboarding }) {
  const enabledModules = config.enabledModules || {};
  const defaultView = config.defaultView || "calendar";
  const themeMode = config.themeMode || "system";

  const toggleModule = (key) => {
    // Must keep at least one module enabled
    const current = { ...enabledModules, [key]: !enabledModules[key] };
    const enabledCount = Object.values(current).filter(Boolean).length;
    if (enabledCount === 0) return; // can't disable all

    onChange("enabledModules", current);

    // If we disabled the default view, switch default to first enabled
    if (key === defaultView && !current[key]) {
      const first = VIEWS.find((v) => current[v.key]);
      if (first) onChange("defaultView", first.key);
    }
  };

  return (
    <View>
      {/* Color theme: light, dark or the phone's setting */}
      <View style={styles.section}>
        <Text style={styles.groupTitle}>{tr("ערכת צבעים")}</Text>
        <View style={styles.themeRow}>
          {THEMES.map((t) => {
            const active = themeMode === t.key;
            return (
              <TouchableOpacity
                key={t.key}
                style={[styles.themeOption, active && styles.themeOptionActive]}
                onPress={() => onChange("themeMode", t.key)}
                activeOpacity={0.7}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
              >
                <Ionicons
                  name={t.icon}
                  size={20}
                  color={active ? T.accent : T.textSecondary}
                />
                <Text
                  style={[styles.themeLabel, active && styles.viewLabelActive]}
                >
                  {t.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <Text style={styles.hint}>
          {tr("\"לפי הטלפון\" עובר לכהה כשהטלפון במצב כהה.")}
        </Text>
      </View>

      {/* App language: Hebrew (right-to-left) or English (left-to-right) */}
      <View style={styles.section}>
        <Text style={styles.groupTitle}>{isRTL() ? "שפה · Language" : "Language · שפה"}</Text>
        <View style={styles.themeRow}>
          {LANGS.map((l) => {
            const active = (config.language === "en" ? "en" : "he") === l.key;
            return (
              <TouchableOpacity
                key={l.key}
                style={[styles.themeOption, active && styles.themeOptionActive]}
                onPress={() => onChange("language", l.key)}
                activeOpacity={0.7}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
              >
                <Ionicons
                  name="language-outline"
                  size={20}
                  color={active ? T.accent : T.textSecondary}
                />
                <Text
                  style={[styles.themeLabel, active && styles.viewLabelActive]}
                >
                  {l.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Default start view */}
      <View style={styles.section}>
        <Text style={styles.groupTitle}>{tr("מסך פתיחה")}</Text>
        <View style={styles.card}>
          {VIEWS.filter((v) => enabledModules[v.key] !== false).map((v, i, arr) => (
            <View key={v.key}>
              <TouchableOpacity
                style={styles.viewRow}
                onPress={() => onChange("defaultView", v.key)}
                activeOpacity={0.7}
              >
                <Ionicons
                  name={
                    defaultView === v.key
                      ? "radio-button-on"
                      : "radio-button-off"
                  }
                  size={20}
                  color={defaultView === v.key ? T.accent : T.textSecondary}
                />
                <Ionicons
                  name={v.icon}
                  size={16}
                  color={defaultView === v.key ? T.accent : T.textSecondary}
                  style={flip({ marginRight: 4 })}
                />
                <Text
                  style={[
                    styles.viewLabel,
                    defaultView === v.key && styles.viewLabelActive,
                  ]}
                >
                  {v.label}
                </Text>
              </TouchableOpacity>
              {i < arr.length - 1 && <View style={styles.divider} />}
            </View>
          ))}
        </View>
      </View>

      {/* Module toggles */}
      <View style={styles.section}>
        <Text style={styles.groupTitle}>{tr("מודולים פעילים")}</Text>
        <View style={styles.card}>
          {MODULES.map((m, i) => {
            const enabled = enabledModules[m.key] !== false;
            const enabledCount = Object.values(enabledModules).filter(Boolean).length;
            const isLast = !enabled || enabledCount <= 1;
            return (
              <View key={m.key}>
                <View style={styles.moduleRow}>
                  <Switch
                    value={enabled}
                    onValueChange={() => toggleModule(m.key)}
                    trackColor={{ false: T.border, true: T.green }}
                    thumbColor="#fff"
                    disabled={enabled && isLast}
                  />
                  <View style={styles.moduleInfo}>
                    <Ionicons
                      name={m.icon}
                      size={16}
                      color={enabled ? T.accent : T.textMuted}
                    />
                    <Text
                      style={[
                        styles.moduleLabel,
                        !enabled && styles.moduleLabelDisabled,
                      ]}
                    >
                      {m.label}
                    </Text>
                  </View>
                </View>
                {i < MODULES.length - 1 && <View style={styles.divider} />}
              </View>
            );
          })}
        </View>
        <Text style={styles.hint}>{tr("לפחות מודול אחד חייב להישאר פעיל")}</Text>
      </View>

      {/* Salary screens rebuilt to run like the apps in בית (one at a
          time); off goes back to the old screen. */}
      <View style={styles.section}>
        <Text style={styles.groupTitle}>{tr("מסכים חדשים (ניסיון)")}</Text>
        <View style={styles.card}>
          {SANDBOX_SCREENS.map((m, i) => {
            const on = sandboxScreenOn(config, m.key);
            return (
              <View key={m.key}>
                <View style={styles.moduleRow}>
                  <Switch
                    value={on}
                    onValueChange={(v) => onChange("sandboxScreens", { ...(config.sandboxScreens || {}), [m.key]: v })}
                    trackColor={{ false: T.border, true: T.green }}
                    thumbColor="#fff"
                    accessibilityLabel={tr(m.label)}
                  />
                  <View style={styles.moduleInfo}>
                    <Ionicons name="flask-outline" size={16} color={on ? T.accent : T.textMuted} />
                    <Text style={[styles.moduleLabel, !on && styles.moduleLabelDisabled]}>{tr(m.label)}</Text>
                  </View>
                </View>
                {i < SANDBOX_SCREENS.length - 1 && <View style={styles.divider} />}
              </View>
            );
          })}
        </View>
        <Text style={styles.hint}>
          {tr("הגרסה החדשה של המסך רצה כמו האפליקציות שבונים בבית. כיבוי מחזיר את המסך הקודם.")}
        </Text>
        {/* The first launch runs once, so its new version can be looked at here. */}
        {onPreviewOnboarding ? (
          <TouchableOpacity style={styles.previewBtn} onPress={onPreviewOnboarding} activeOpacity={0.7}>
            <Ionicons name="eye-outline" size={16} color={T.accent} />
            <Text style={styles.previewText}>{tr("הצגת ההפעלה הראשונה")}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  section: { marginBottom: 8 },
  groupTitle: {
    color: T.textMuted,
    fontSize: 11,
    fontWeight: "700",
    textAlign: "right",
    marginBottom: 6,
    letterSpacing: 0.5,
  },
  card: {
    backgroundColor: T.cardBg,
    borderRadius: T.radiusMd,
    borderWidth: 1,
    borderColor: T.border,
    overflow: "hidden",
  },
  divider: { height: 1, backgroundColor: T.divider, marginRight: 12 },

  // Color theme
  themeRow: { flexDirection: "row-reverse", gap: 8 },
  themeOption: {
    flex: 1,
    alignItems: "center",
    gap: 6,
    paddingVertical: 12,
    backgroundColor: T.cardBg,
    borderRadius: T.radiusMd,
    borderWidth: 1,
    borderColor: T.border,
  },
  themeOptionActive: {
    borderColor: T.accent,
    borderWidth: 2,
    backgroundColor: T.accentLight,
  },
  themeLabel: { color: T.text, fontSize: 13 },

  // Default view selector
  viewRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  viewLabel: {
    flex: 1,
    color: T.text,
    fontSize: 14,
    textAlign: "right",
  },
  viewLabelActive: {
    color: T.accent,
    fontWeight: "700",
  },

  // Module toggles
  moduleRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  moduleInfo: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 8,
    flex: 1,
  },
  moduleLabel: {
    color: T.text,
    fontSize: 14,
  },
  moduleLabelDisabled: {
    color: T.textMuted,
  },
  previewBtn: {
    flexDirection: "row-reverse",
    alignItems: "center",
    alignSelf: "flex-end",
    gap: 6,
    marginTop: 10,
    paddingVertical: 6,
  },
  previewText: { color: T.accent, fontSize: 13, fontWeight: "700" },
  hint: {
    color: T.textMuted,
    fontSize: 11,
    textAlign: "right",
    marginTop: 6,
  },
}));
