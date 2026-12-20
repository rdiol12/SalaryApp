/**
 * The code editor, for scripts and app files: syntax colors, line numbers
 * that stay in line (long lines scroll sideways instead of wrapping), smart
 * typing, coding keys above the keyboard, undo/redo, find and replace,
 * Prettier formatting, suggestions (api, the code's own names, what
 * modules export), a syntax check while typing, test runs with a console,
 * errors you tap to jump to, full screen with a font size, and the AI
 * helper. Help and examples are one tap away.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View, TextInput, TouchableOpacity, ScrollView, Modal, StyleSheet, Platform, InputAccessoryView,
  KeyboardAvoidingView, Text as RNText, useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Text from "../../../shared/i18n/Text";
import Ionicons from "../../../shared/i18n/Ionicons";
import { t } from "../../../shared/i18n";
import { darkTheme as T, themedStyles } from "../../../shared/theme.js";
import { MONO } from "../../../shared/monoFont.js";
import { suggestionsAt, insertSuggestion, API_HELP } from "./codeHelp.js";
import { tokenize, decorate, matchBracket, CODE_COLORS } from "./codeTokens.js";
import {
  smartType, typeKey, indent, outdent, toggleComment, moveCursor, lineStart, lineOf, longestLine,
  emptyHistory, record, undo as undoStep, redo as redoStep, findAll, nextMatch, replaceOne, replaceAll,
} from "./codeEdit.js";
import { KeyBar, ToolButton, FindBar, ConsolePanel } from "./codeParts.js";
import AiPanel from "./AiPanel.js";
import { TEMPLATES } from "../templates.js";
import { explainError } from "../explainError.js";
import { useScriptHost } from "../scripts/ScriptHost.js";

const FONT_KEY = "code_editor_font_size";
const FONT_MIN = 10;
const FONT_MAX = 22;
const PAD = 10;
// Bigger than this, the code is drawn in one color so typing stays quick.
const MAX_COLORED = 40000;
const FORMATTABLE = new Set(["js", "ts", "jsx"]);
const web = Platform.OS === "web";

function HelpModal({ visible, onClose, onUseExample }) {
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
          <Text style={styles.para}>
            {t("בעורך: צבעים לפי סוג הקוד, סוגריים ומירכאות נסגרים לבד, Enter שומר הזחה. בשורת המקשים יש חיצים, ביטול וחזרה. console.log מוצג בקונסול אחרי הרצת בדיקה. לחיצה על שגיאה קופצת לשורה שלה.")}
          </Text>
          {API_HELP.map((h) => (
            <View key={h.code} style={styles.helpRow}>
              <RNText style={mono.text} selectable>{h.code}</RNText>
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
                <RNText style={[mono.text, { fontSize: 11 }]} selectable>{code}</RNText>
              </View>
            );
          })}
        </ScrollView>
      </View>
    </Modal>
  );
}

/**
 * Props: value, onCommit(text) (on blur and after tools), onDraft(text)
 * (every change), onTest(code) and onCheck(code) (sandbox answers), lang,
 * previewStyle, modules (for suggestions and the AI), title,
 * embedded (fills its parent: the app code workspace), aiFiles and
 * onAiChanges (other files the AI may read and change).
 */
export default function CodeEditor({
  value, onCommit, onDraft, onTest, onCheck, lang = "js", previewStyle, modules, title,
  embedded = false, aiFiles, onAiChanges, onCursor,
}) {
  const host = useScriptHost();
  const c = T.isDark ? CODE_COLORS.dark : CODE_COLORS.light;
  const [draft, setDraftState] = useState(String(value ?? ""));
  const draftRef = useRef(draft);
  const hist = useRef(emptyHistory(draft));
  const [, bump] = useState(0);
  const [sel, setSel] = useState({ start: 0, end: 0 });
  const selRef = useRef(sel);
  const selBefore = useRef(sel);
  const [forceSel, setForceSel] = useState(null);
  const [test, setTest] = useState(null);
  const [logs, setLogs] = useState(null);
  const [help, setHelp] = useState(false);
  const [ai, setAi] = useState(false);
  const [full, setFull] = useState(false);
  const [focused, setFocused] = useState(false);
  const [fontSize, setFontSize] = useState(13);
  const [find, setFind] = useState(null); // { query, replacement, caseSensitive, index }
  const [viewW, setViewW] = useState(300);
  const [viewH, setViewH] = useState(400);
  const inputRef = useRef(null);
  const vRef = useRef(null);
  const hRef = useRef(null);
  const scroll = useRef({ x: 0, y: 0 });
  const accessoryId = useRef(`code-keys-${Math.random().toString(36).slice(2)}`).current;
  const { height: screenH } = useWindowDimensions();

  // A new value from outside (another file, a reset): start over.
  useEffect(() => {
    const v = String(value ?? "");
    if (v === draftRef.current) return;
    draftRef.current = v;
    hist.current = emptyHistory(v);
    setDraftState(v);
    setTest(null);
    setLogs(null);
  }, [value]);
  // Every keystroke, for live checks (onCommit waits for the field to blur).
  useEffect(() => {
    onDraft?.(draft);
  }, [draft]);
  useEffect(() => {
    AsyncStorage.getItem(FONT_KEY)
      .then((v) => v && setFontSize(Math.min(FONT_MAX, Math.max(FONT_MIN, Number(v) || 13))))
      .catch(() => {});
  }, []);

  const LINE = Math.round(fontSize * 1.5);
  const CW = fontSize * 0.6;

  const commit = (text = draftRef.current) => {
    if (text !== value) onCommit?.(text);
  };

  /** Puts new text in the editor (one undo step unless `merge`). */
  const setText = useCallback((text, nextSel, { merge = false, push = true } = {}) => {
    draftRef.current = text;
    if (push) hist.current = record(hist.current, text, nextSel || selRef.current, { merge });
    setDraftState(text);
    if (nextSel) {
      selRef.current = nextSel;
      setSel(nextSel);
      setForceSel(nextSel);
    }
    setTest((v) => (v && !v.running ? null : v));
  }, []);

  const onChangeText = (v) => {
    const prev = draftRef.current;
    // iPhone reports the new selection before the new text; Android after.
    const before = Platform.OS === "ios" ? selBefore.current : selRef.current;
    const smart = smartType(prev, v, before.start === before.end ? before.start : undefined, lang);
    if (smart) setText(smart.text, { start: smart.cursor, end: smart.cursor }, { merge: true });
    else setText(v, null, { merge: true });
  };

  const scrollToCaret = (pos, text = draftRef.current) => {
    const { line, col } = lineOf(text, pos);
    const x = col * CW;
    const y = (line - 1) * LINE + PAD;
    const sx = scroll.current.x;
    const visW = viewW - gutterW - 16;
    if (x < sx) hRef.current?.scrollTo?.({ x: Math.max(0, x - 40), animated: false });
    else if (x > sx + visW) hRef.current?.scrollTo?.({ x: x - visW + 40, animated: false });
    if (full || embedded) {
      const sy = scroll.current.y;
      const visH = viewH - LINE * 2;
      if (y < sy) vRef.current?.scrollTo?.({ y: Math.max(0, y - LINE), animated: true });
      else if (y > sy + visH) vRef.current?.scrollTo?.({ y: y - visH + LINE, animated: true });
    }
  };

  const onSelectionChange = (e) => {
    const s = e.nativeEvent.selection;
    selBefore.current = selRef.current;
    selRef.current = s;
    setSel(s);
    if (forceSel) setForceSel(null);
    scrollToCaret(s.end);
    onCursor?.(lineOf(draftRef.current, s.end));
  };

  const apply = (r) => {
    setText(r.text, r.sel);
    scrollToCaret(r.sel.end, r.text);
    inputRef.current?.focus?.();
  };

  const onKey = (k) => {
    const text = draftRef.current;
    const s = selRef.current;
    if (k === "tab") return apply(indent(text, s));
    if (k === "outdent") return apply(outdent(text, s));
    if (k === "comment") return apply(toggleComment(text, s, lang));
    return apply(typeKey(text, s, k));
  };
  const onMove = (dir) => {
    const pos = moveCursor(draftRef.current, selRef.current.end, dir);
    const next = { start: pos, end: pos };
    selRef.current = next;
    setSel(next);
    setForceSel(next);
    scrollToCaret(pos);
    inputRef.current?.focus?.();
  };
  const doUndo = () => {
    hist.current = undoStep(hist.current);
    const { text, sel: s } = hist.current.now;
    setText(text, s, { push: false });
    bump((n) => n + 1);
  };
  const doRedo = () => {
    hist.current = redoStep(hist.current);
    const { text, sel: s } = hist.current.now;
    setText(text, s, { push: false });
    bump((n) => n + 1);
  };

  const suggestions = useMemo(
    () => suggestionsAt(draft, sel.start, { lang, modules }),
    [draft, sel.start, lang, modules],
  );
  const applySuggestion = (s) => {
    const { text, cursor } = insertSuggestion(draftRef.current, selRef.current.start, s);
    setText(text, { start: cursor, end: cursor });
  };

  const showError = (answer) =>
    setTest({ error: answer.error, line: answer.module ? null : answer.line, module: answer.module, moduleLine: answer.line });

  const runTest = async () => {
    commit();
    setTest({ running: true });
    const answer = await onTest(draftRef.current);
    setLogs(answer.logs?.length ? answer.logs : null);
    if (!answer.ok) return showError(answer);
    const result = answer.result === null || answer.result === undefined ? "—" : JSON.stringify(answer.result);
    const asks = (answer.actions || []).map((a) => a.action);
    setTest({
      text:
        t("תוצאה: {0}", result.length > 300 ? `${result.slice(0, 300)}…` : result) +
        (asks.length ? t("\nבלחיצה היה מבצע: {0}", asks.join(", ")) : "") +
        (answer.alerts?.length ? t("\nהודעות: {0}", answer.alerts.join(" | ")) : ""),
    });
  };

  // Syntax check: compiles the code (and the app's modules) without running it.
  const runCheck = async () => {
    commit();
    setTest({ running: true });
    const answer = await onCheck(draftRef.current);
    if (!answer.ok) return showError(answer);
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
        showError(answer);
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

  const canFormat = !!host && FORMATTABLE.has(lang);
  const runFormat = async () => {
    const answer = await host.run(draftRef.current, { format: true, lang });
    if (!answer.ok) return showError({ error: t("אי אפשר לסדר: {0}", answer.error), line: answer.line });
    if (answer.formatted !== draftRef.current) {
      const pos = Math.min(selRef.current.end, answer.formatted.length);
      setText(answer.formatted, { start: pos, end: pos });
      commit(answer.formatted);
    }
    setTest({ text: t("הקוד סודר ✓") });
  };

  const jumpToLine = (line) => {
    if (!line) return;
    const pos = lineStart(draftRef.current, line);
    const next = { start: pos, end: pos };
    selRef.current = next;
    setSel(next);
    setForceSel(next);
    scrollToCaret(pos);
    inputRef.current?.focus?.();
  };

  const changeFont = (d) => {
    const next = Math.min(FONT_MAX, Math.max(FONT_MIN, fontSize + d));
    setFontSize(next);
    AsyncStorage.setItem(FONT_KEY, String(next)).catch(() => {});
  };

  // ---- find and replace ----
  const matches = useMemo(
    () => (find?.query ? findAll(draft, find.query, { caseSensitive: find.caseSensitive }) : []),
    [draft, find?.query, find?.caseSensitive],
  );
  const findIndex = matches.length ? Math.min(find?.index ?? 0, matches.length - 1) : -1;
  const goMatch = (back) => {
    if (!matches.length) return;
    const from = findIndex >= 0 ? matches[findIndex].start + (back ? 0 : 1) : selRef.current.end;
    const k = nextMatch(matches, from, back);
    setFind((f) => ({ ...f, index: k }));
    scrollToCaret(matches[k].start);
  };
  const replaceCurrent = () => {
    if (findIndex < 0) return;
    const m = matches[findIndex];
    const text = replaceOne(draftRef.current, m, find.replacement || "");
    const end = m.start + (find.replacement || "").length;
    setText(text, { start: end, end });
    commit(text);
  };
  const replaceEvery = () => {
    const r = replaceAll(draftRef.current, find.query, find.replacement || "", { caseSensitive: find.caseSensitive });
    if (!r.count) return;
    setText(r.text, { start: 0, end: 0 });
    commit(r.text);
    setTest({ text: t("הוחלפו {0} מופעים", r.count) });
  };

  // ---- drawing ----
  const lines = useMemo(() => draft.split("\n"), [draft]);
  const badLine = test?.line;
  const badText = badLine ? lines[badLine - 1] : null;
  const cursorLine = useMemo(() => lineOf(draft, sel.end).line, [draft, sel.end]);
  const gutterW = Math.round(Math.max(2, String(lines.length).length) * CW + 16);
  const codeW = Math.max(viewW - gutterW, Math.ceil(longestLine(draft) * CW) + PAD * 2 + 24);
  const minH = embedded || full ? Math.max(viewH, LINE * 8) : Math.max(180, LINE * 6);

  const tokens = useMemo(() => {
    if (draft.length > MAX_COLORED) return [{ text: draft, type: "plain" }];
    const ranges = matches.map((m, k) => ({ start: m.start, end: m.end, mark: k === findIndex ? "findNow" : "find" }));
    if (badLine && badText !== undefined && badText !== null) {
      const start = lineStart(draft, badLine);
      ranges.push({ start, end: start + Math.max(1, badText.length), mark: "errorLine" });
    }
    if (sel.start === sel.end) {
      const pair = matchBracket(draft, sel.start, lang);
      if (pair) pair.forEach((p) => ranges.push({ start: p, end: p + 1, mark: "bracketMatch" }));
    }
    return decorate(tokenize(draft, lang), ranges);
  }, [draft, lang, matches, findIndex, badLine, sel.start, sel.end]);

  const codeText = {
    fontFamily: MONO,
    fontSize,
    lineHeight: LINE,
    textAlign: "left",
    writingDirection: "ltr",
  };
  const spans = tokens.map((tk, i) => {
    const mark = tk.marks && tk.marks[tk.marks.length - 1];
    return (
      <RNText key={i} style={{ color: c[tk.type] || c.text, backgroundColor: mark ? c[mark] : undefined }}>
        {tk.text}
      </RNText>
    );
  });

  const inputProps = {
    ref: inputRef,
    onChangeText,
    onSelectionChange,
    selection: forceSel || undefined,
    onFocus: () => setFocused(true),
    onBlur: () => {
      setFocused(false);
      commit();
    },
    onEndEditing: () => commit(),
    multiline: true,
    scrollEnabled: false,
    autoCapitalize: "none",
    autoCorrect: false,
    spellCheck: false,
    autoComplete: "off",
    keyboardType: Platform.OS === "ios" ? "ascii-capable" : "default",
    smartQuotesType: "disabled",
    smartDashesType: "disabled",
    textAlign: "left",
    textAlignVertical: "top",
    inputAccessoryViewID: Platform.OS === "ios" ? accessoryId : undefined,
    selectionColor: c.caret,
    accessibilityLabel: title || t("קוד"),
  };
  const fieldStyle = [codeText, { width: codeW, minHeight: minH, padding: PAD, paddingTop: PAD, color: c.text }];

  const field = web ? (
    // The web can't color the text inside a text field: the colored copy
    // sits under a field whose own text is see-through.
    <View style={{ width: codeW }}>
      <RNText style={[fieldStyle, F.layer]} pointerEvents="none">
        {spans}
        {"\n"}
      </RNText>
      <TextInput {...inputProps} value={draft} style={[fieldStyle, { color: "transparent", caretColor: c.caret, outlineStyle: "none" }]} />
    </View>
  ) : (
    <TextInput {...inputProps} style={fieldStyle}>
      {spans}
    </TextInput>
  );

  const gutter = (
    <View style={[F.gutter, { width: gutterW, backgroundColor: c.gutterBg, paddingTop: PAD, minHeight: minH }]}>
      {lines.map((_, i) => {
        const n = i + 1;
        const bad = n === badLine;
        return (
          <TouchableOpacity key={n} onPress={() => jumpToLine(n)} disabled={!bad} activeOpacity={0.6}>
            <RNText
              style={[
                codeText,
                F.lineNo,
                { color: bad ? "#E06C75" : n === cursorLine && focused ? c.text : c.gutterText },
                bad && { fontWeight: "800" },
              ]}
            >
              {bad ? `● ${n}` : n}
            </RNText>
          </TouchableOpacity>
        );
      })}
    </View>
  );

  const surface = (
    <View
      style={[F.codeBox, { backgroundColor: c.bg, borderColor: c.gutterText + "44" }, (embedded || full) && { flex: 1 }]}
      onLayout={(e) => {
        setViewW(e.nativeEvent.layout.width);
        setViewH(e.nativeEvent.layout.height);
      }}
    >
      <ScrollView
        ref={vRef}
        scrollEnabled={embedded || full}
        nestedScrollEnabled
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={32}
        onScroll={(e) => {
          scroll.current.y = e.nativeEvent.contentOffset.y;
        }}
        style={embedded || full ? { flex: 1 } : null}
      >
        <View style={F.codeRow}>
          {gutter}
          <ScrollView
            ref={hRef}
            horizontal
            keyboardShouldPersistTaps="handled"
            showsHorizontalScrollIndicator={false}
            scrollEventThrottle={32}
            onScroll={(e) => {
              scroll.current.x = e.nativeEvent.contentOffset.x;
            }}
          >
            {field}
          </ScrollView>
        </View>
      </ScrollView>
    </View>
  );

  const keyBar = (
    <KeyBar
      c={c}
      onKey={onKey}
      onMove={onMove}
      onUndo={doUndo}
      onRedo={doRedo}
      canUndo={hist.current.past.length > 0}
      canRedo={hist.current.future.length > 0}
      onDone={() => inputRef.current?.blur?.()}
    />
  );

  const toolbar = (
    <View style={[F.toolbar, { backgroundColor: c.gutterBg, borderColor: c.gutterText + "44" }]}>
      <ToolButton c={c} icon="arrow-undo-outline" label={t("ביטול")} onPress={doUndo} disabled={!hist.current.past.length} />
      <ToolButton c={c} icon="arrow-redo-outline" label={t("חזרה")} onPress={doRedo} disabled={!hist.current.future.length} />
      <ToolButton c={c} icon="search-outline" label={t("חיפוש והחלפה")} active={!!find} onPress={() => setFind(find ? null : { query: "", replacement: "", caseSensitive: false, index: 0 })} />
      <ToolButton c={c} text="//" label={t("הערה / ביטול הערה")} onPress={() => onKey("comment")} />
      {canFormat ? <ToolButton c={c} icon="color-wand-outline" label={t("סידור הקוד")} onPress={runFormat} /> : null}
      <ToolButton c={c} text="A−" label={t("הקטנת הגופן")} onPress={() => changeFont(-1)} disabled={fontSize <= FONT_MIN} />
      <ToolButton c={c} text="A+" label={t("הגדלת הגופן")} onPress={() => changeFont(1)} disabled={fontSize >= FONT_MAX} />
      <ToolButton c={c} icon="sparkles-outline" label={t("עזרה מ-AI")} onPress={() => setAi(true)} />
      <View style={{ flex: 1 }} />
      <RNText style={[F.status, { color: c.gutterText }]}>{`${lineOf(draft, sel.end).line}:${lineOf(draft, sel.end).col + 1}`}</RNText>
      {!embedded ? (
        <ToolButton c={c} icon={full ? "contract-outline" : "expand-outline"} label={full ? t("יציאה ממסך מלא") : t("מסך מלא")} onPress={() => { commit(); setFull(!full); }} />
      ) : null}
    </View>
  );

  const findBar = find ? (
    <FindBar
      c={c}
      query={find.query}
      setQuery={(q) => setFind((f) => ({ ...f, query: q, index: 0 }))}
      replacement={find.replacement}
      setReplacement={(r) => setFind((f) => ({ ...f, replacement: r }))}
      caseSensitive={find.caseSensitive}
      setCaseSensitive={(v) => setFind((f) => ({ ...f, caseSensitive: v, index: 0 }))}
      count={matches.length}
      index={findIndex}
      onNext={() => goMatch(false)}
      onPrev={() => goMatch(true)}
      onReplace={replaceCurrent}
      onReplaceAll={replaceEvery}
      onClose={() => setFind(null)}
    />
  ) : null;

  const suggestRow = suggestions.length && focused ? (
    <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} contentContainerStyle={F.suggestRow}>
      {suggestions.map((s) => (
        <TouchableOpacity key={s.label} style={[F.suggest, { backgroundColor: c.caret + "22" }]} onPress={() => applySuggestion(s)}>
          <RNText style={[F.suggestText, { color: c.caret }]}>{s.label}</RNText>
        </TouchableOpacity>
      ))}
    </ScrollView>
  ) : null;

  const actions = (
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
  );

  const results = (
    <>
      {test?.text ? <Text style={previewStyle || styles.preview} selectable>{test.text}</Text> : null}
      {test?.error ? (
        <TouchableOpacity style={styles.errorBox} onPress={() => jumpToLine(badLine)} disabled={!badLine} activeOpacity={0.7}>
          <Text style={[previewStyle || styles.preview, { color: T.red }]} selectable>
            {test.module
              ? t("שגיאה במודול {0}{1}: {2}", test.module, test.moduleLine ? t(" (שורה {0})", test.moduleLine) : "", test.error)
              : badLine
                ? t("שגיאה בשורה {0}: {1}", badLine, test.error)
                : t("שגיאה: {0}", test.error)}
          </Text>
          {badText !== null && badText !== undefined ? (
            <RNText style={[mono.text, { color: T.red }]} selectable>{`${badLine} | ${badText}`}</RNText>
          ) : null}
          {badLine ? <Text style={styles.jumpHint}>{t("לחיצה כאן קופצת לשורה")}</Text> : null}
          {explainError(test.error) ? (
            <Text style={[previewStyle || styles.preview, { color: T.text }]}>{`💡 ${t(...explainError(test.error))}`}</Text>
          ) : null}
        </TouchableOpacity>
      ) : null}
      <ConsolePanel c={c} logs={logs} onClear={() => setLogs(null)} />
    </>
  );

  // The keys sit above the keyboard on iPhone; elsewhere under the code while typing.
  const keys =
    Platform.OS === "ios" ? (
      <InputAccessoryView nativeID={accessoryId}>{keyBar}</InputAccessoryView>
    ) : focused ? (
      keyBar
    ) : null;

  const modals = (
    <>
      <HelpModal
        visible={help}
        onClose={() => setHelp(false)}
        onUseExample={(code) => {
          setHelp(false);
          setText(code, { start: 0, end: 0 });
          commit(code);
          setTest(null);
        }}
      />
      <AiPanel
        visible={ai}
        onClose={() => setAi(false)}
        lang={lang}
        title={title}
        code={draft}
        otherFiles={aiFiles}
        onApply={(code, others) => {
          setAi(false);
          const changed = typeof code === "string" && code !== draftRef.current;
          if (changed) setText(code, { start: 0, end: 0 });
          if (onAiChanges) {
            // The owner writes every changed file at once (this one included).
            const all = [...(changed ? [{ path: title, content: code }] : []), ...(others || [])];
            if (all.length) onAiChanges(all);
          } else if (changed) commit(code);
          setTest({ text: t("השינויים של ה-AI הוחלו. אפשר לבטל עם ↶.") });
        }}
      />
    </>
  );

  if (embedded) {
    return (
      <View style={{ flex: 1, gap: 6 }}>
        {toolbar}
        {findBar}
        {surface}
        {suggestRow}
        {Platform.OS !== "ios" && focused ? keyBar : null}
        <View style={{ maxHeight: screenH * 0.3 }}>
          <ScrollView contentContainerStyle={{ gap: 6 }} keyboardShouldPersistTaps="handled">
            {actions}
            {results}
          </ScrollView>
        </View>
        {Platform.OS === "ios" ? <InputAccessoryView nativeID={accessoryId}>{keyBar}</InputAccessoryView> : null}
        {modals}
      </View>
    );
  }

  return (
    <View style={{ gap: 6 }}>
      {toolbar}
      {findBar}
      {full ? <View style={[F.codeBox, F.placeholder, { backgroundColor: c.bg }]}><Text style={styles.preview}>{t("הקוד פתוח במסך מלא")}</Text></View> : surface}
      {!full ? suggestRow : null}
      {!full ? keys : null}
      {actions}
      {results}
      <Modal visible={full} animationType="slide" presentationStyle="fullScreen" onRequestClose={() => setFull(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
            <View style={[F.fullHead, { borderColor: c.gutterText + "44" }]}>
              <RNText style={[F.fullTitle, { color: c.text }]} numberOfLines={1}>{title || t("עורך הקוד")}</RNText>
              <TouchableOpacity onPress={() => { commit(); setFull(false); }} hitSlop={10}>
                <Text style={[styles.done, { color: c.caret }]}>{t("סיום")}</Text>
              </TouchableOpacity>
            </View>
            <View style={{ flex: 1, padding: 8, gap: 6 }}>
              {toolbar}
              {findBar}
              {surface}
              {suggestRow}
              {Platform.OS !== "ios" && focused ? keyBar : null}
              {test?.error || test?.text || logs ? (
                <ScrollView style={{ maxHeight: screenH * 0.25 }} contentContainerStyle={{ gap: 6 }}>{results}</ScrollView>
              ) : null}
            </View>
            {Platform.OS === "ios" ? <InputAccessoryView nativeID={accessoryId}>{keyBar}</InputAccessoryView> : null}
          </KeyboardAvoidingView>
        </SafeAreaView>
        {modals}
      </Modal>
      {!full ? modals : null}
    </View>
  );
}

const mono = StyleSheet.create({
  text: { fontFamily: MONO, fontSize: 12, color: "#888", textAlign: "left", writingDirection: "ltr" },
});

const styles = themedStyles(() => StyleSheet.create({
    actions: { flexDirection: "row-reverse", gap: 16, alignItems: "center", flexWrap: "wrap" },
    actionBtn: { flexDirection: "row-reverse", alignItems: "center", gap: 6, paddingVertical: 4 },
    actionText: { color: T.accent, fontWeight: "700" },
    errorBox: { gap: 4 },
    jumpHint: { fontSize: 11, color: T.textSecondary, textAlign: "right" },
    preview: { fontSize: 13, color: T.textSecondary, textAlign: "right" },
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

// Code styles stay out of themedStyles: English mirroring would flip them.
const F = StyleSheet.create({
    codeBox: { borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, overflow: "hidden", direction: "ltr" },
    codeRow: { flexDirection: "row", direction: "ltr", alignItems: "stretch" },
    gutter: { alignItems: "flex-end", paddingRight: 6, paddingLeft: 4 },
    lineNo: { textAlign: "right" },
    layer: { position: "absolute", top: 0, left: 0 },
    toolbar: { flexDirection: "row", direction: "ltr", alignItems: "center", gap: 2, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 4, paddingVertical: 2, flexWrap: "wrap" },
    status: { fontFamily: MONO, fontSize: 11, paddingHorizontal: 6 },
    suggestRow: { gap: 6, flexDirection: "row", direction: "ltr" },
    suggest: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
    suggestText: { fontFamily: MONO, fontSize: 12, writingDirection: "ltr" },
    placeholder: { height: 80, alignItems: "center", justifyContent: "center" },
    fullHead: { flexDirection: "row", direction: "ltr", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
    fullTitle: { fontFamily: MONO, fontSize: 14, fontWeight: "700", flex: 1, marginRight: 12 },
});
