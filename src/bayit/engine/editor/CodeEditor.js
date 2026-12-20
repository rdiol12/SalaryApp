/**
 * The script code field: line numbers, suggestions for `api` as you type,
 * a test run that points at the line with the error, and a help page with
 * the whole api and examples.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { View, TextInput, TouchableOpacity, ScrollView, Modal, StyleSheet } from "react-native";
import Text from "../../../shared/i18n/Text";
import Ionicons from "../../../shared/i18n/Ionicons";
import { t } from "../../../shared/i18n";
import { darkTheme as T, themedStyles } from "../../../shared/theme.js";
import { suggestionsAt, insertSuggestion, API_HELP } from "./codeHelp.js";
import { TEMPLATES } from "../templates.js";
import { explainError } from "../explainError.js";

const LINE = 19;

function HelpModal({ visible, onClose, onUseExample }) {
  const L = ltr();
  const examples = TEMPLATES.filter((tp) => tp.kind === "block" && tp.build().type === "script");
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={styles.sheet}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} hitSlop={10}>
            <Text style={styles.done}>{t("סגירה")}</Text>
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{t("עזרה לסקריפטים")}</Text>
          <View style={{ width: 50 }} />
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 48 }}>
          <Text style={styles.para}>
            {t("סקריפט הוא קוד JavaScript שרץ בתוך האפליקציה, בלי אינטרנט. הוא מקבל את api, ומה שהוא מחזיר (return) מוצג במסך.")}
          </Text>
          {API_HELP.map((h) => (
            <View key={h.code} style={styles.helpRow}>
              <Text style={L.mono} selectable>{h.code}</Text>
              <Text style={styles.para}>{t(h.text)}</Text>
            </View>
          ))}
          <Text style={styles.groupTitle}>{t("דוגמאות")}</Text>
          {examples.map((tp) => {
            const code = tp.build().props.code;
            return (
              <View key={tp.id} style={styles.example}>
                <View style={styles.exampleHead}>
                  <Text style={styles.exampleTitle}>{tp.title}</Text>
                  <TouchableOpacity onPress={() => onUseExample(code)} style={styles.useBtn}>
                    <Text style={styles.useText}>{t("להשתמש בקוד הזה")}</Text>
                  </TouchableOpacity>
                </View>
                <Text style={[L.mono, { fontSize: 11 }]} selectable>{code}</Text>
              </View>
            );
          })}
        </ScrollView>
      </View>
    </Modal>
  );
}

export default function CodeEditor({ value, onCommit, onDraft, onTest, onCheck, lang = "js", inputStyle, previewStyle }) {
  const [draft, setDraft] = useState(value ?? "");
  const [sel, setSel] = useState({ start: 0, end: 0 });
  const [test, setTest] = useState(null);
  const [help, setHelp] = useState(false);
  useEffect(() => setDraft(value ?? ""), [value]);
  // Every keystroke, for live checks (onCommit waits for the field to blur).
  useEffect(() => {
    onDraft?.(draft);
  }, [draft]);

  const commit = (text = draft) => {
    if (text !== value) onCommit(text);
  };
  const lines = String(draft).split("\n").length;
  const suggestions = useMemo(() => suggestionsAt(String(draft), sel.start), [draft, sel.start]);

  const apply = (s) => {
    const { text, cursor } = insertSuggestion(String(draft), sel.start, s);
    setDraft(text);
    setSel({ start: cursor, end: cursor });
    setForceSel({ start: cursor, end: cursor });
  };

  const runTest = async () => {
    commit();
    setTest({ running: true });
    const answer = await onTest(draft);
    if (!answer.ok) return setTest({ error: answer.error, line: answer.module ? null : answer.line, module: answer.module, moduleLine: answer.line });
    const result = answer.result === null || answer.result === undefined ? "—" : JSON.stringify(answer.result);
    const asks = (answer.actions || []).map((a) => a.action);
    setTest({
      text:
        t("תוצאה: {0}", result.length > 300 ? `${result.slice(0, 300)}…` : result) +
        (asks.length ? t("\nבלחיצה היה מבצע: {0}", asks.join(", ")) : "") +
        (answer.alerts?.length ? t("\nהודעות: {0}", answer.alerts.join(" | ")) : ""),
    });
  };

  // Syntax check: compiles the code (and the mini app's modules) without running it.
  const runCheck = async () => {
    commit();
    setTest({ running: true });
    const answer = await onCheck(draft);
    if (!answer.ok) return setTest({ error: answer.error, line: answer.module ? null : answer.line, module: answer.module, moduleLine: answer.line });
    setTest({ text: t("התחביר תקין ✓") });
  };

  // Checks the syntax a moment after typing stops (not on first open).
  const typed = useRef(false);
  const hadError = useRef(false);
  useEffect(() => {
    if (!onCheck || lang === "html") return undefined;
    if (!typed.current) {
      typed.current = true;
      return undefined;
    }
    let live = true;
    const timer = setTimeout(async () => {
      const answer = await onCheck(draft);
      if (!live) return;
      if (!answer.ok) {
        hadError.current = true;
        setTest({ error: answer.error, line: answer.module ? null : answer.line, module: answer.module, moduleLine: answer.line });
      } else if (hadError.current) {
        // Say so once the mistake is fixed.
        hadError.current = false;
        setTest({ text: t("התחביר תקין ✓") });
      }
    }, 800);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [draft]);

  const L = ltr();
  const [forceSel, setForceSel] = useState(null);
  const badLine = test?.line;
  const badText = badLine ? String(draft).split("\n")[badLine - 1] : null;

  return (
    <View style={{ gap: 6 }}>
      <View style={L.codeBox}>
        <View style={L.gutter}>
          <Text style={L.gutterText}>
            {Array.from({ length: lines }, (_, i) => i + 1).map((n) => (
              <Text key={n} style={n === badLine ? { color: T.red, fontWeight: "800" } : null}>
                {`${n}\n`}
              </Text>
            ))}
          </Text>
        </View>
        <TextInput
          style={[inputStyle, L.code]}
          value={String(draft)}
          onChangeText={(v) => {
            setDraft(v);
            if (test) setTest(null);
          }}
          onSelectionChange={(e) => {
            setSel(e.nativeEvent.selection);
            if (forceSel) setForceSel(null);
          }}
          selection={forceSel || undefined}
          onEndEditing={() => commit()}
          onBlur={() => commit()}
          multiline
          scrollEnabled={false}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          textAlign="left"
          textAlignVertical="top"
        />
      </View>
      {suggestions.length ? (
        <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} contentContainerStyle={L.suggestRow}>
          {suggestions.map((s) => (
            <TouchableOpacity key={s.label} style={styles.suggest} onPress={() => apply(s)}>
              <Text style={L.suggestText}>{s.label}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      ) : null}
      <View style={styles.actions}>
        {onCheck && lang !== "html" ? (
          <TouchableOpacity style={styles.actionBtn} onPress={runCheck} disabled={test?.running}>
            <Ionicons name="checkmark-done-outline" size={16} color={T.accent} />
            <Text style={styles.actionText}>{t("בדיקת תחביר")}</Text>
          </TouchableOpacity>
        ) : null}
        {onTest && lang !== "html" && lang !== "jsx" ? (
          <TouchableOpacity style={styles.actionBtn} onPress={runTest} disabled={test?.running}>
            <Ionicons name="play-outline" size={16} color={T.accent} />
            <Text style={styles.actionText}>{test?.running ? t("רץ…") : t("הרצת בדיקה")}</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity style={styles.actionBtn} onPress={() => setHelp(true)}>
          <Ionicons name="help-circle-outline" size={16} color={T.accent} />
          <Text style={styles.actionText}>{t("עזרה ודוגמאות")}</Text>
        </TouchableOpacity>
      </View>
      {test?.text ? <Text style={previewStyle} selectable>{test.text}</Text> : null}
      {test?.error ? (
        <View style={styles.errorBox}>
          <Text style={[previewStyle, { color: T.red }]} selectable>
            {test.module
              ? t("שגיאה במודול {0}{1}: {2}", test.module, test.moduleLine ? t(" (שורה {0})", test.moduleLine) : "", test.error)
              : badLine
                ? t("שגיאה בשורה {0}: {1}", badLine, test.error)
                : t("שגיאה: {0}", test.error)}
          </Text>
          {badText !== null && badText !== undefined ? (
            <Text style={[L.mono, { color: T.red }]} selectable>{`${badLine} | ${badText}`}</Text>
          ) : null}
          {explainError(test.error) ? (
            <Text style={[previewStyle, { color: T.text }]}>{`💡 ${t(...explainError(test.error))}`}</Text>
          ) : null}
        </View>
      ) : null}
      <HelpModal
        visible={help}
        onClose={() => setHelp(false)}
        onUseExample={(code) => {
          setHelp(false);
          setDraft(code);
          commit(code);
          setTest(null);
        }}
      />
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  suggest: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: T.accentLight },
  actions: { flexDirection: "row-reverse", gap: 16, alignItems: "center" },
  actionBtn: { flexDirection: "row-reverse", alignItems: "center", gap: 6, paddingVertical: 4 },
  actionText: { color: T.accent, fontWeight: "700" },
  errorBox: { gap: 4 },
  sheet: { flex: 1, backgroundColor: T.bg, paddingTop: 12 },
  header: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 8 },
  headerTitle: { fontSize: 17, fontWeight: "800", color: T.text },
  done: { fontSize: 16, fontWeight: "700", color: T.accent },
  groupTitle: { fontSize: 13, fontWeight: "700", color: T.textSecondary, textAlign: "right", marginTop: 10 },
  para: { fontSize: 14, color: T.text, textAlign: "right", lineHeight: 20 },
  helpRow: { backgroundColor: T.cardBg, borderRadius: 12, padding: 10, gap: 4, borderWidth: 1, borderColor: T.border },
  example: { backgroundColor: T.cardBg, borderRadius: 12, padding: 10, gap: 8, borderWidth: 1, borderColor: T.border },
  exampleHead: { flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center" },
  exampleTitle: { fontSize: 15, fontWeight: "700", color: T.text },
  useBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: T.accent },
  useText: { color: "#fff", fontWeight: "700", fontSize: 13 },
}));

// Code reads left to right in both languages, so these are never mirrored.
const ltr = () => ({
  codeBox: { flexDirection: "row", direction: "ltr", alignItems: "stretch" },
  gutter: { paddingTop: 10, paddingHorizontal: 6, backgroundColor: T.inputBg, borderTopLeftRadius: 10, borderBottomLeftRadius: 10, opacity: 0.8 },
  gutterText: { fontFamily: "Menlo", fontSize: 12, lineHeight: LINE, color: T.textSecondary, textAlign: "right", writingDirection: "ltr" },
  code: { flex: 1, minHeight: 180, fontFamily: "Menlo", fontSize: 13, lineHeight: LINE, writingDirection: "ltr", textAlign: "left", borderTopLeftRadius: 0, borderBottomLeftRadius: 0 },
  suggestRow: { gap: 6, flexDirection: "row", direction: "ltr" },
  suggestText: { fontFamily: "Menlo", fontSize: 12, color: T.accent, writingDirection: "ltr" },
  mono: { fontFamily: "Menlo", fontSize: 12, color: T.text, textAlign: "left", writingDirection: "ltr" },
});
