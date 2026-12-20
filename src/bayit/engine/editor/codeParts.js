/**
 * Pieces of the code editor: the coding key row (shown above the keyboard
 * on iPhone, under the code elsewhere), the find and replace bar, the
 * toolbar buttons and the console panel.
 */
import React from "react";
import { View, TextInput, TouchableOpacity, ScrollView, Text as RNText, StyleSheet } from "react-native";
import Text from "../../../shared/i18n/Text";
import Ionicons from "../../../shared/i18n/Ionicons";
import { t } from "../../../shared/i18n";
import { MONO } from "../../../shared/monoFont.js";

export const CODE_KEYS = [
  "tab", "{", "}", "(", ")", "[", "]", ";", "=", '"', "'", "`", ":", ".", ",", "<", ">", "/", "!", "&", "|", "+", "-", "*", "=>", "outdent", "comment",
];
const KEY_LABEL = { tab: "⇥", outdent: "⇤", comment: "//" };

/** One row of coding keys, arrows, and undo/redo. */
export function KeyBar({ c, onKey, onMove, onUndo, onRedo, canUndo, canRedo, onDone }) {
  const key = (k, label, onPress, disabled) => (
    <TouchableOpacity
      key={k}
      onPress={onPress}
      disabled={disabled}
      style={[styles.key, { backgroundColor: c.gutterBg, borderColor: c.gutterText + "55" }, disabled && { opacity: 0.35 }]}
      accessibilityLabel={label}
    >
      <RNText style={[styles.keyText, { color: c.text }]}>{label}</RNText>
    </TouchableOpacity>
  );
  return (
    <View style={[styles.keyBar, { backgroundColor: c.bg, borderTopColor: c.gutterText + "44" }]}>
      <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} contentContainerStyle={styles.keyRow}>
        {key("undo", "↶", onUndo, !canUndo)}
        {key("redo", "↷", onRedo, !canRedo)}
        {key("left", "←", () => onMove("left"))}
        {key("right", "→", () => onMove("right"))}
        {key("up", "↑", () => onMove("up"))}
        {key("down", "↓", () => onMove("down"))}
        {CODE_KEYS.map((k) => key(k, KEY_LABEL[k] || k, () => onKey(k)))}
      </ScrollView>
      {onDone ? (
        <TouchableOpacity onPress={onDone} style={styles.keyDone} hitSlop={8} accessibilityLabel={t("סגירת המקלדת")}>
          <Ionicons name="chevron-down" size={20} color={c.caret} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

/** A small icon button on the editor's toolbar. */
export function ToolButton({ icon, label, onPress, active, disabled, c, text }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      style={[styles.tool, active && { backgroundColor: c.caret + "33" }, disabled && { opacity: 0.35 }]}
      accessibilityLabel={label}
      hitSlop={4}
    >
      {text ? <RNText style={[styles.toolText, { color: c.text }]}>{text}</RNText> : <Ionicons name={icon} size={18} color={active ? c.caret : c.text} />}
    </TouchableOpacity>
  );
}

/** Find and replace. */
export function FindBar({ c, query, setQuery, replacement, setReplacement, caseSensitive, setCaseSensitive, count, index, onNext, onPrev, onReplace, onReplaceAll, onClose }) {
  const input = (value, onChange, placeholder, label) => (
    <TextInput
      value={value}
      onChangeText={onChange}
      placeholder={placeholder}
      placeholderTextColor={c.gutterText}
      autoCapitalize="none"
      autoCorrect={false}
      spellCheck={false}
      accessibilityLabel={label}
      style={[styles.findInput, { color: c.text, backgroundColor: c.gutterBg, borderColor: c.gutterText + "55" }]}
    />
  );
  return (
    <View style={[styles.findBar, { backgroundColor: c.bg, borderColor: c.gutterText + "44" }]}>
      <View style={styles.findRow}>
        {input(query, setQuery, t("חיפוש"), t("חיפוש"))}
        <RNText style={[styles.findCount, { color: c.gutterText }]}>{query ? `${count ? index + 1 : 0}/${count}` : ""}</RNText>
        <ToolButton c={c} icon="chevron-up" label={t("הקודם")} onPress={onPrev} disabled={!count} />
        <ToolButton c={c} icon="chevron-down" label={t("הבא")} onPress={onNext} disabled={!count} />
        <ToolButton c={c} text="Aa" label={t("התאמת אותיות גדולות וקטנות")} active={caseSensitive} onPress={() => setCaseSensitive(!caseSensitive)} />
        <ToolButton c={c} icon="close" label={t("סגירה")} onPress={onClose} />
      </View>
      <View style={styles.findRow}>
        {input(replacement, setReplacement, t("החלפה ב…"), t("החלפה ב…"))}
        <TouchableOpacity onPress={onReplace} disabled={!count} style={[styles.findBtn, !count && { opacity: 0.4 }]}>
          <Text style={[styles.findBtnText, { color: c.caret }]}>{t("החלפה")}</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={onReplaceAll} disabled={!count} style={[styles.findBtn, !count && { opacity: 0.4 }]}>
          <Text style={[styles.findBtnText, { color: c.caret }]}>{t("הכול")}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const LEVEL_COLOR = { warn: "#E5C07B", error: "#E06C75", info: "#61AFEF", log: null, print: null };

/** What the script wrote with console.log (and print in Python / Lua). */
export function ConsolePanel({ c, logs, onClear }) {
  if (!logs?.length) return null;
  return (
    <View style={[styles.console, { backgroundColor: c.bg, borderColor: c.gutterText + "44" }]}>
      <View style={styles.consoleHead}>
        <RNText style={[styles.consoleTitle, { color: c.gutterText }]}>{t("קונסול")}</RNText>
        {onClear ? (
          <TouchableOpacity onPress={onClear} hitSlop={8}>
            <Ionicons name="trash-outline" size={14} color={c.gutterText} />
          </TouchableOpacity>
        ) : null}
      </View>
      <ScrollView style={{ maxHeight: 180 }} nestedScrollEnabled>
        {logs.map((l, i) => (
          <RNText key={i} selectable style={[styles.consoleLine, { color: LEVEL_COLOR[l.level] || c.text }]}>
            {`${l.level === "warn" ? "⚠ " : l.level === "error" ? "✖ " : "› "}${l.text}`}
          </RNText>
        ))}
      </ScrollView>
    </View>
  );
}

// Code reads left to right in every language, so nothing here is mirrored.
const styles = StyleSheet.create({
  keyBar: { flexDirection: "row", direction: "ltr", alignItems: "center", borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 6 },
  keyRow: { gap: 6, paddingHorizontal: 8, flexDirection: "row", direction: "ltr" },
  key: { minWidth: 34, height: 34, paddingHorizontal: 8, borderRadius: 7, borderWidth: StyleSheet.hairlineWidth, alignItems: "center", justifyContent: "center" },
  keyText: { fontFamily: MONO, fontSize: 15, fontWeight: "600" },
  keyDone: { paddingHorizontal: 10, height: 34, justifyContent: "center" },
  tool: { width: 32, height: 30, borderRadius: 7, alignItems: "center", justifyContent: "center" },
  toolText: { fontFamily: MONO, fontSize: 13, fontWeight: "700" },
  findBar: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, padding: 6, gap: 6, direction: "ltr" },
  findRow: { flexDirection: "row", direction: "ltr", alignItems: "center", gap: 4 },
  findInput: { flex: 1, height: 32, borderRadius: 7, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 8, fontFamily: MONO, fontSize: 13, textAlign: "left", writingDirection: "ltr" },
  findCount: { fontFamily: MONO, fontSize: 11, minWidth: 34, textAlign: "center" },
  findBtn: { paddingHorizontal: 8, height: 32, justifyContent: "center" },
  findBtnText: { fontWeight: "700", fontSize: 13 },
  console: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, padding: 8, gap: 4, direction: "ltr" },
  consoleHead: { flexDirection: "row", direction: "ltr", justifyContent: "space-between", alignItems: "center" },
  consoleTitle: { fontSize: 11, fontWeight: "800", letterSpacing: 0.5, textTransform: "uppercase" },
  consoleLine: { fontFamily: MONO, fontSize: 12, lineHeight: 18, textAlign: "left", writingDirection: "ltr" },
});
