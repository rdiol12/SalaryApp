/**
 * The code workspace of an app, laid out like a desktop code editor: the
 * app's folder in a side panel (app.json, modules/, screens/…), open files
 * as tabs on top, and the code editor filling the rest. Tap a file to open
 * it; changes go into the app being edited and are kept with "Save".
 */
import React, { useMemo, useState } from "react";
import { View, TouchableOpacity, ScrollView, Modal, StyleSheet, TextInput, Alert, Platform, KeyboardAvoidingView, Text as RNText, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "../../../shared/i18n/Ionicons";
import { t } from "../../../shared/i18n";
import { darkTheme as T } from "../../../shared/theme.js";
import { MONO } from "../../../shared/monoFont.js";
import CodeEditor from "./CodeEditor.js";
import ShellPanel from "./ShellPanel.js";
import { tokenize, CODE_COLORS } from "./codeTokens.js";
import { listAppFiles, writeAppFile, addModuleFile, deleteModuleFile } from "../appFiles.js";
import { langFromFileName } from "../miniApps.js";
import { useScriptHost } from "../scripts/ScriptHost.js";

const ICONS = { js: "logo-javascript", ts: "code-slash", jsx: "logo-react", python: "logo-python", lua: "moon-outline", html: "logo-html5", json: "settings-outline" };
const ICON_COLORS = { js: "#E5C07B", ts: "#61AFEF", jsx: "#56B6C2", python: "#98C379", lua: "#C678DD", html: "#E06C75", json: "#D19A66" };

/** A file shown, not edited (app.json). */
function CodeView({ code, lang, c }) {
  const tokens = useMemo(() => tokenize(code, lang === "json" ? "js" : lang), [code, lang]);
  return (
    <ScrollView style={[S.view, { backgroundColor: c.bg, borderColor: c.gutterText + "44" }]}>
      <ScrollView horizontal>
        <RNText style={[S.viewText, { color: c.text }]} selectable>
          {tokens.map((tk, i) => (
            <RNText key={i} style={{ color: c[tk.type] || c.text }}>{tk.text}</RNText>
          ))}
        </RNText>
      </ScrollView>
    </ScrollView>
  );
}

export default function AppWorkspace({ visible, app, onChange, onClose, startPath }) {
  const host = useScriptHost();
  const c = T.isDark ? CODE_COLORS.dark : CODE_COLORS.light;
  const { width } = useWindowDimensions();
  const wide = width >= 700;
  const files = useMemo(() => listAppFiles(app), [app]);
  const [tabs, setTabs] = useState(startPath ? [startPath] : []);
  const [active, setActive] = useState(startPath || null);
  const [sidebar, setSidebar] = useState(!startPath || wide);
  const [closed, setClosed] = useState({}); // folder -> collapsed
  const [newName, setNewName] = useState(null);
  const [cursor, setCursor] = useState(null);
  const [terminal, setTerminal] = useState(false);

  const file = files.find((f) => f.path === active) || null;
  const openTabs = tabs.filter((p) => files.some((f) => f.path === p));

  const open = (path) => {
    setTabs((list) => (list.includes(path) ? list : [...list, path]));
    setActive(path);
    if (!wide) setSidebar(false);
  };
  const closeTab = (path) => {
    const rest = openTabs.filter((p) => p !== path);
    setTabs(rest);
    if (active === path) setActive(rest[rest.length - 1] || null);
  };

  const write = (path, text) => {
    const now = files.find((f) => f.path === path);
    if (now && now.code === text) return;
    onChange(writeAppFile(app, path, text));
  };

  // Syntax check with the app's other modules, like the module editor.
  const check = (text) => {
    if (!host || !file || file.lang === "html") return Promise.resolve({ ok: true });
    if (file.kind === "module") {
      const others = (app.modules || []).filter((m) => m.name !== file.module);
      return host.run("", { check: true, modules: [...others, { name: file.module, lang: file.lang, code: text }] });
    }
    return host.run(text, { check: true, lang: file.lang, modules: app.modules || [] });
  };

  const addFile = () => {
    const name = String(newName || "").trim();
    if (!name) return setNewName(null);
    const withExt = /\.[a-z]+$/i.test(name) ? name : `${name}.js`;
    if (!langFromFileName(withExt)) return Alert.alert("", t("סוגי קבצים: .js .ts .jsx .py .lua"));
    const r = addModuleFile(app, withExt, "");
    if (!r) return Alert.alert("", t("כבר יש קובץ בשם הזה"));
    onChange(r.app);
    setNewName(null);
    open(r.path);
  };

  const removeFile = (f) =>
    Alert.alert(t("מחיקת הקובץ"), t("למחוק את {0}?", f.name), [
      { text: t("ביטול"), style: "cancel" },
      {
        text: t("מחיקה"),
        style: "destructive",
        onPress: () => {
          closeTab(f.path);
          onChange(deleteModuleFile(app, f.path));
        },
      },
    ]);

  // ---- the side panel ----
  const folders = [];
  files.forEach((f) => {
    if (!folders.includes(f.folder)) folders.push(f.folder);
  });
  if (!folders.includes("modules")) folders.splice(1, 0, "modules");

  const fileRow = (f, depth) => (
    <TouchableOpacity
      key={f.path}
      onPress={() => open(f.path)}
      onLongPress={f.kind === "module" ? () => removeFile(f) : undefined}
      style={[S.row, { paddingLeft: 10 + depth * 14 }, f.path === active && { backgroundColor: c.caret + "33" }]}
    >
      <Ionicons name={ICONS[f.lang] || "document-outline"} size={14} color={ICON_COLORS[f.lang] || c.gutterText} />
      <RNText style={[S.rowText, { color: c.text }]} numberOfLines={1}>{f.name}</RNText>
      {f.readOnly ? <Ionicons name="lock-closed-outline" size={11} color={c.gutterText} /> : null}
    </TouchableOpacity>
  );
  const folderRow = (folder, depth) => {
    const name = folder.split("/").pop();
    const isClosed = closed[folder];
    return (
      <View key={`dir:${folder}`} style={[S.row, { paddingLeft: 6 + depth * 14 }]}>
        <TouchableOpacity style={S.dirBtn} onPress={() => setClosed({ ...closed, [folder]: !isClosed })}>
          <Ionicons name={isClosed ? "chevron-forward" : "chevron-down"} size={12} color={c.gutterText} />
          <Ionicons name={isClosed ? "folder-outline" : "folder-open-outline"} size={14} color="#E5C07B" />
          <RNText style={[S.rowText, { color: c.text, fontWeight: "700" }]} numberOfLines={1}>{name}</RNText>
        </TouchableOpacity>
        {folder === "modules" ? (
          <TouchableOpacity onPress={() => setNewName(newName === null ? "" : null)} hitSlop={8} accessibilityLabel={t("קובץ חדש")}>
            <Ionicons name="add" size={16} color={c.caret} />
          </TouchableOpacity>
        ) : null}
      </View>
    );
  };

  const tree = [];
  const shownDirs = new Set();
  const dirHidden = (folder) => {
    const parts = folder.split("/");
    for (let k = 1; k <= parts.length; k++) if (closed[parts.slice(0, k).join("/")]) return true;
    return false;
  };
  for (const folder of folders) {
    const parts = folder ? folder.split("/") : [];
    for (let k = 1; k <= parts.length; k++) {
      const dir = parts.slice(0, k).join("/");
      if (shownDirs.has(dir)) continue;
      shownDirs.add(dir);
      const parent = parts.slice(0, k - 1).join("/");
      if (k > 1 && dirHidden(parent)) continue;
      tree.push(folderRow(dir, k));
      if (dir === "modules" && newName !== null && !dirHidden("modules")) {
        tree.push(
          <View key="new" style={[S.row, { paddingLeft: 10 + 2 * 14 }]}>
            <TextInput
              autoFocus
              value={newName}
              onChangeText={setNewName}
              onSubmitEditing={addFile}
              onBlur={addFile}
              placeholder="utils.js"
              placeholderTextColor={c.gutterText}
              autoCapitalize="none"
              autoCorrect={false}
              style={[S.newInput, { color: c.text, borderColor: c.caret }]}
            />
          </View>,
        );
      }
    }
    if (dirHidden(folder)) continue;
    files.filter((f) => f.folder === folder).forEach((f) => tree.push(fileRow(f, parts.length + 1)));
    if (folder === "modules" && !files.some((f) => f.folder === "modules") && newName === null && !dirHidden("modules")) {
      tree.push(
        <RNText key="no-modules" style={[S.empty, { color: c.gutterText, paddingLeft: 10 + 2 * 14 }]}>{t("אין עדיין קבצים")}</RNText>,
      );
    }
  }

  const panel = (
    <View style={[S.sidebar, { backgroundColor: c.gutterBg, borderColor: c.gutterText + "33", width: wide ? 250 : Math.min(280, width * 0.78) }, !wide && S.overlay]}>
      <RNText style={[S.explorer, { color: c.gutterText }]}>{t("קבצים")}</RNText>
      <TouchableOpacity style={[S.row, { paddingLeft: 6 }]} onPress={() => setClosed({ ...closed, "": !closed[""] })}>
        <Ionicons name={closed[""] ? "chevron-forward" : "chevron-down"} size={12} color={c.gutterText} />
        <RNText style={[S.rowText, { color: c.text, fontWeight: "800" }]} numberOfLines={1}>{`apps/${app.name || app.id}`}</RNText>
      </TouchableOpacity>
      <ScrollView keyboardShouldPersistTaps="handled">{closed[""] ? null : tree}</ScrollView>
      <RNText style={[S.tip, { color: c.gutterText }]}>{t("לחיצה ארוכה על מודול מוחקת אותו")}</RNText>
    </View>
  );

  const tabBar = openTabs.length ? (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={[S.tabs, { borderColor: c.gutterText + "33" }]} contentContainerStyle={S.tabsRow}>
      {openTabs.map((p) => {
        const f = files.find((x) => x.path === p);
        const on = p === active;
        return (
          <TouchableOpacity key={p} onPress={() => setActive(p)} style={[S.tab, { backgroundColor: on ? c.bg : c.gutterBg, borderTopColor: on ? c.caret : "transparent" }]}>
            <Ionicons name={ICONS[f.lang] || "document-outline"} size={12} color={ICON_COLORS[f.lang] || c.gutterText} />
            <RNText style={[S.tabText, { color: on ? c.text : c.gutterText }]} numberOfLines={1}>{f.name}</RNText>
            <TouchableOpacity onPress={() => closeTab(p)} hitSlop={8} accessibilityLabel={t("סגירת הקובץ")}>
              <Ionicons name="close" size={13} color={c.gutterText} />
            </TouchableOpacity>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  ) : null;

  const aiFiles = files.filter((f) => !f.readOnly && f.path !== active).map((f) => ({ path: f.path, lang: f.lang, code: f.code }));

  const editorArea = (
    <View style={{ flex: 1 }}>
      {tabBar}
      <View style={{ flex: 1, padding: 8, display: terminal && !file ? "none" : "flex" }}>
        {!file ? (
          <View style={S.blank}>
            <Ionicons name="code-slash" size={40} color={c.gutterText} />
            <RNText style={[S.blankText, { color: c.gutterText }]}>{t("בחרו קובץ מהרשימה כדי לערוך אותו")}</RNText>
            {!sidebar ? (
              <TouchableOpacity onPress={() => setSidebar(true)}>
                <RNText style={{ color: c.caret, fontWeight: "700" }}>{t("הצגת הקבצים")}</RNText>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : file.readOnly ? (
          <CodeView code={file.code} lang={file.lang} c={c} />
        ) : (
          <CodeEditor
            key={file.path}
            embedded
            value={file.code}
            lang={file.lang}
            title={file.path}
            modules={app.modules || []}
            onDraft={(text) => write(file.path, text)}
            onCommit={(text) => write(file.path, text)}
            onCheck={host && file.lang !== "html" ? check : null}
            onCursor={setCursor}
            aiFiles={aiFiles}
            onAiChanges={(changes) => onChange(changes.reduce((a, ch) => writeAppFile(a, ch.path, ch.content), app))}
          />
        )}
      </View>
      {terminal ? (
        <View style={{ flex: file ? 0.9 : 1 }}>
          <ShellPanel app={app} onChange={onChange} host={host} onOpen={open} c={c} onClose={() => setTerminal(false)} />
        </View>
      ) : null}
    </View>
  );

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <View style={[S.head, { borderColor: c.gutterText + "33" }]}>
            <TouchableOpacity onPress={() => setSidebar(!sidebar)} hitSlop={10} accessibilityLabel={t("הצגת הקבצים")}>
              <Ionicons name={sidebar ? "documents" : "documents-outline"} size={20} color={c.caret} />
            </TouchableOpacity>
            <RNText style={[S.headTitle, { color: c.text }]} numberOfLines={1}>
              {file ? file.path : app.name}
            </RNText>
            {cursor && file && !file.readOnly ? (
              <RNText style={[S.headStatus, { color: c.gutterText }]}>{`${file.lang} · ${cursor.line}:${cursor.col + 1}`}</RNText>
            ) : null}
            <TouchableOpacity onPress={() => setTerminal(!terminal)} hitSlop={10} accessibilityLabel={t("טרמינל")}>
              <Ionicons name={terminal ? "terminal" : "terminal-outline"} size={19} color={c.caret} />
            </TouchableOpacity>
            <TouchableOpacity onPress={onClose} hitSlop={10}>
              <RNText style={[S.done, { color: c.caret }]}>{t("סיום")}</RNText>
            </TouchableOpacity>
          </View>
          <View style={S.body}>
            {sidebar && wide ? panel : null}
            {editorArea}
            {sidebar && !wide ? (
              <>
                <TouchableOpacity style={S.backdrop} activeOpacity={1} onPress={() => setSidebar(false)} />
                {panel}
              </>
            ) : null}
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

// Laid out left to right like any code editor, in both languages.
const S = StyleSheet.create({
  head: { flexDirection: "row", direction: "ltr", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  headTitle: { flex: 1, fontFamily: MONO, fontSize: 13, fontWeight: "700" },
  headStatus: { fontFamily: MONO, fontSize: 11 },
  done: { fontSize: 16, fontWeight: "700" },
  body: { flex: 1, flexDirection: "row", direction: "ltr" },
  sidebar: { borderRightWidth: StyleSheet.hairlineWidth, paddingTop: 8 },
  overlay: { position: "absolute", top: 0, bottom: 0, left: 0, zIndex: 3, elevation: 6, shadowColor: "#000", shadowOpacity: 0.3, shadowRadius: 12 },
  backdrop: { position: "absolute", top: 0, bottom: 0, left: 0, right: 0, backgroundColor: "rgba(0,0,0,0.35)", zIndex: 2 },
  explorer: { fontSize: 11, fontWeight: "800", letterSpacing: 1, paddingHorizontal: 12, paddingBottom: 6 },
  row: { flexDirection: "row", direction: "ltr", alignItems: "center", gap: 6, paddingVertical: 6, paddingRight: 10 },
  dirBtn: { flex: 1, flexDirection: "row", direction: "ltr", alignItems: "center", gap: 6 },
  rowText: { flex: 1, fontFamily: MONO, fontSize: 13, textAlign: "left" },
  empty: { fontSize: 12, fontStyle: "italic", paddingVertical: 4 },
  tip: { fontSize: 11, padding: 10, textAlign: "left" },
  newInput: { flex: 1, borderWidth: 1, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 3, fontFamily: MONO, fontSize: 13, textAlign: "left" },
  tabs: { flexGrow: 0, borderBottomWidth: StyleSheet.hairlineWidth },
  tabsRow: { flexDirection: "row", direction: "ltr" },
  tab: { flexDirection: "row", direction: "ltr", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderTopWidth: 2, maxWidth: 200 },
  tabText: { fontFamily: MONO, fontSize: 12, flexShrink: 1 },
  blank: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 24 },
  blankText: { fontSize: 14, textAlign: "center" },
  view: { flex: 1, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, padding: 10 },
  viewText: { fontFamily: MONO, fontSize: 12, lineHeight: 18, textAlign: "left", writingDirection: "ltr" },
});
