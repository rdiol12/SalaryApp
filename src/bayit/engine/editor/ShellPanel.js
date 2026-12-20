/**
 * The terminal of the code workspace. With the real shell
 * (engine/nativeShell.js) it runs Unix commands on the app's folder:
 * ios_system on iPhone, the phone's own shell on Android. Commands that need
 * Bayit itself (run, js, python, lua, check, format, open) run in the script
 * sandbox (engine/shell.js). Without the real shell (older builds, web),
 * shell.js answers everything.
 *
 * The editor's files are written to the folder before each real command,
 * and modules the command changed, added or removed come back into the app.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { View, TouchableOpacity, ScrollView, StyleSheet, TextInput, Text as RNText } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import Ionicons from "../../../shared/i18n/Ionicons";
import { t } from "../../../shared/i18n";
import { MONO } from "../../../shared/monoFont.js";
import { runCommand, completeLine } from "../shell.js";
import { appendText, shellKind, routeCommand, runNative, sendInput, stopNative, nativeCommands, virtualCwd, shortPath } from "../nativeShell.js";
import { appFolderOf, writeAppFolder, readAppModules } from "../miniAppFiles.js";

const MAX_LINES = 1500;
const KIND_COLORS = { err: "#E06C75", ok: "#98C379", dir: "#61AFEF", warn: "#E5C07B" };
const KEYS = ["Tab", "↑", "↓", "|", ">", "~", "/", "-", "*", "&&"];

const sameModules = (a, b) => {
  const key = (list) => JSON.stringify((list || []).map((m) => [m.name, m.lang, m.code || ""]).sort((x, y) => x[0].localeCompare(y[0])));
  return key(a) === key(b);
};

export default function ShellPanel({ app, onChange, host, onOpen, c, onClose }) {
  const kind = useMemo(() => shellKind(), []);
  const root = FileSystem.documentDirectory || "";
  const appDir = appFolderOf(app.id);
  const [lines, setLines] = useState(() => [
    { text: kind ? `Bayit terminal · ${kind === "ios_system" ? "ios_system (a-Shell engine)" : "Android shell"}` : "Bayit terminal", kind: "dim" },
    { text: t("הקלידו help לרשימת הפקודות"), kind: "dim" },
  ]);
  const [input, setInput] = useState("");
  const [cwd, setCwd] = useState(kind && appDir ? appDir : "");
  const [history, setHistory] = useState([]);
  const [histPos, setHistPos] = useState(null);
  const [runId, setRunId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [options, setOptions] = useState([]);
  const appRef = useRef(app);
  appRef.current = app;
  const scroll = useRef(null);
  const inputRef = useRef(null);

  const runRef = useRef(null);
  runRef.current = runId;
  // Closing the terminal stops what is still running.
  useEffect(() => () => runRef.current && stopNative(runRef.current), []);

  const add = (more) => setLines((l) => {
    const next = [...l, ...more];
    return next.length > MAX_LINES ? next.slice(next.length - MAX_LINES) : next;
  });
  const prompt = kind ? `${shortPath(root, cwd)} $` : `~/apps/${app.name || app.id}${cwd ? `/${cwd}` : ""} $`;

  const ctxFor = () => ({
    app: appRef.current,
    setApp: onChange,
    cwd: kind ? virtualCwd(appDir, cwd) : cwd,
    host,
    data: {},
    open: onOpen,
    history,
  });

  const runBayit = async (line) => {
    const res = await runCommand(line, ctxFor());
    if (res.clear) {
      setLines([]);
      return;
    }
    add(res.out || []);
    if (!kind && res.cwd !== undefined) setCwd(res.cwd);
    if (kind && /^\s*help\b/.test(line)) {
      const cmds = await nativeCommands();
      if (cmds.length) add([{ text: "", kind: "dim" }, { text: t("פקודות מערכת:"), kind: "dim" }, { text: cmds.join("  "), kind: "out" }]);
    }
  };

  const runReal = async (line) => {
    try {
      await writeAppFolder(appRef.current);
    } catch (e) {
      add([{ text: String(e?.message || e), kind: "err" }]);
    }
    const { id, done } = runNative(line, {
      cwd,
      root,
      onOutput: (text, k) => setLines((l) => appendText(l, text, k)),
    });
    setRunId(id);
    const r = await done;
    setRunId(null);
    setLines((l) => {
      const last = l[l.length - 1];
      return last && last.open && last.text === "" ? l.slice(0, -1) : l.map((x, i) => (i === l.length - 1 ? { ...x, open: false } : x));
    });
    if (r.error) add([{ text: r.error, kind: "err" }]);
    if (r.cwd) setCwd(r.cwd);
    const mods = await readAppModules(appRef.current.id);
    if (mods && !sameModules(mods, appRef.current.modules)) {
      onChange({ ...appRef.current, modules: mods.map((m) => ({ ...((appRef.current.modules || []).find((x) => x.name === m.name) || {}), ...m })) });
    }
  };

  const submit = async () => {
    const line = input;
    setInput("");
    setOptions([]);
    setHistPos(null);
    if (runId) {
      // A running command is waiting for input.
      add([{ text: line, kind: "cmd" }]);
      sendInput(runId, `${line}\n`);
      return;
    }
    add([{ text: `${prompt} ${line}`, kind: "cmd" }]);
    if (!line.trim()) return;
    setHistory((h) => (h[h.length - 1] === line ? h : [...h, line].slice(-200)));
    setBusy(true);
    try {
      if (routeCommand(line, !!kind) === "native") await runReal(line);
      else await runBayit(line);
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  };

  const recall = (dir) => {
    if (!history.length) return;
    const pos = histPos === null ? history.length : histPos;
    const next = Math.max(0, Math.min(history.length, pos + dir));
    setHistPos(next === history.length ? null : next);
    setInput(next === history.length ? "" : history[next]);
  };

  const complete = () => {
    if (kind && !/\s/.test(input.trim())) {
      // First word: Bayit's commands and the real ones.
      nativeCommands().then((cmds) => {
        const all = [...new Set([...cmds, "help", "clear", "history", "run", "js", "node", "python", "lua", "check", "format", "open"])];
        const hits = all.filter((x) => x.startsWith(input.trim())).sort();
        if (hits.length === 1) setInput(`${hits[0]} `);
        setOptions(hits.length > 1 ? hits.slice(0, 40) : []);
      });
      return;
    }
    const r = completeLine(input, ctxFor());
    setInput(r.text);
    setOptions(r.options);
  };

  const key = (k) => {
    if (k === "Tab") return complete();
    if (k === "↑") return recall(-1);
    if (k === "↓") return recall(1);
    setInput((s) => (k === "&&" ? `${s.replace(/\s*$/, "")} && ` : s + k));
    inputRef.current?.focus();
  };

  const colorOf = (k) => (k === "cmd" ? c.caret : k === "dim" ? c.gutterText : KIND_COLORS[k] || c.text);

  return (
    <View style={[S.wrap, { backgroundColor: c.bg, borderColor: c.gutterText + "44" }]}>
      <View style={[S.head, { borderColor: c.gutterText + "33" }]}>
        <Ionicons name="terminal-outline" size={14} color={c.gutterText} />
        <RNText style={[S.title, { color: c.gutterText }]}>{t("טרמינל")}</RNText>
        <View style={{ flex: 1 }} />
        {runId ? (
          <>
            <TouchableOpacity onPress={() => sendInput(runId, "", true)} hitSlop={8} accessibilityLabel={t("סוף הקלט")}>
              <RNText style={[S.ctl, { color: c.gutterText }]}>^D</RNText>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => stopNative(runId)} hitSlop={8} accessibilityLabel={t("עצירת הפקודה")}>
              <RNText style={[S.ctl, { color: KIND_COLORS.err }]}>^C</RNText>
            </TouchableOpacity>
          </>
        ) : null}
        <TouchableOpacity onPress={() => setLines([])} hitSlop={8} accessibilityLabel={t("ניקוי המסך")}>
          <Ionicons name="trash-outline" size={15} color={c.gutterText} />
        </TouchableOpacity>
        {onClose ? (
          <TouchableOpacity onPress={onClose} hitSlop={8} accessibilityLabel={t("סגירת הטרמינל")}>
            <Ionicons name="chevron-down" size={17} color={c.gutterText} />
          </TouchableOpacity>
        ) : null}
      </View>
      <ScrollView
        ref={scroll}
        style={{ flex: 1 }}
        contentContainerStyle={S.screen}
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
        keyboardShouldPersistTaps="handled"
      >
        {lines.map((l, i) => (
          <RNText key={i} selectable style={[S.line, { color: colorOf(l.kind) }]}>
            {l.text || " "}
          </RNText>
        ))}
      </ScrollView>
      {options.length ? (
        <ScrollView horizontal keyboardShouldPersistTaps="handled" style={S.options} contentContainerStyle={S.optionsRow}>
          {options.map((o) => (
            <RNText key={o} style={[S.option, { color: c.text }]}>{o}</RNText>
          ))}
        </ScrollView>
      ) : null}
      <View style={[S.inputRow, { borderColor: c.gutterText + "33" }]}>
        <RNText style={[S.prompt, { color: c.caret }]} numberOfLines={1}>{runId ? "›" : prompt}</RNText>
        <TextInput
          ref={inputRef}
          style={[S.input, { color: c.text }]}
          value={input}
          onChangeText={setInput}
          onSubmitEditing={submit}
          blurOnSubmit={false}
          editable={!busy || !!runId}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          autoComplete="off"
          smartInsertDelete={false}
          returnKeyType="send"
          placeholder={busy && !runId ? "…" : ""}
          placeholderTextColor={c.gutterText}
          accessibilityLabel={t("פקודה")}
        />
      </View>
      <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} contentContainerStyle={S.keys}>
        {KEYS.map((k) => (
          <TouchableOpacity key={k} onPress={() => key(k)} style={[S.key, { borderColor: c.gutterText + "55" }]}>
            <RNText style={[S.keyText, { color: c.text }]}>{k}</RNText>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  );
}

// A terminal reads left to right in every language.
const S = StyleSheet.create({
  wrap: { flex: 1, borderTopWidth: StyleSheet.hairlineWidth, direction: "ltr" },
  head: { flexDirection: "row", direction: "ltr", alignItems: "center", gap: 12, paddingHorizontal: 12, paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth },
  title: { fontSize: 11, fontWeight: "800", letterSpacing: 0.5, textTransform: "uppercase" },
  ctl: { fontFamily: MONO, fontSize: 13, fontWeight: "800" },
  screen: { padding: 10 },
  line: { fontFamily: MONO, fontSize: 12, lineHeight: 17, textAlign: "left", writingDirection: "ltr" },
  options: { flexGrow: 0, maxHeight: 30 },
  optionsRow: { gap: 12, paddingHorizontal: 10, flexDirection: "row", direction: "ltr" },
  option: { fontFamily: MONO, fontSize: 12 },
  inputRow: { flexDirection: "row", direction: "ltr", alignItems: "center", gap: 6, paddingHorizontal: 10, borderTopWidth: StyleSheet.hairlineWidth },
  prompt: { fontFamily: MONO, fontSize: 12, fontWeight: "700", maxWidth: "45%" },
  input: { flex: 1, fontFamily: MONO, fontSize: 13, paddingVertical: 8, textAlign: "left", writingDirection: "ltr" },
  keys: { gap: 6, paddingHorizontal: 8, paddingBottom: 6, flexDirection: "row", direction: "ltr" },
  key: { minWidth: 34, height: 30, paddingHorizontal: 8, borderRadius: 7, borderWidth: StyleSheet.hairlineWidth, alignItems: "center", justifyContent: "center" },
  keyText: { fontFamily: MONO, fontSize: 13, fontWeight: "600" },
});
