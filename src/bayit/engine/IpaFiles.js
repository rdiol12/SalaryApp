/**
 * The files of an .ipa app, as a folder the user can change:
 *   - text files (json, js, html, css, xml, txt, md, strings…) open in the
 *     code editor
 *   - plists (Info.plist and the rest, binary or XML) open as JSON and are
 *     saved back in their own format
 *   - images show a preview
 *   - any file can be replaced with one from Files, shared, or deleted;
 *     new files can be added
 * Images, texts and other resources take effect the next time the app
 * opens. Code (the app's program and its frameworks) needs a new install
 * through SwiftIPA: the list says so.
 */
import React, { useCallback, useEffect, useState } from "react";
import { Modal, View, ScrollView, TouchableOpacity, Alert, StyleSheet, Image, ActivityIndicator, TextInput, FlatList } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as FileSystem from "expo-file-system/legacy";
import * as DocumentPicker from "expo-document-picker";
import * as Sharing from "expo-sharing";
import Text from "../../shared/i18n/Text";
import Ionicons from "../../shared/i18n/Ionicons";
import { darkTheme as T, themedStyles } from "../../shared/theme.js";
import { t } from "../../shared/i18n";
import CodeEditor from "./editor/CodeEditor.js";
import { absUri, plain, readPlist, writePlist, ipaExtras, readBytes, writeBytes, toHex, fromHex } from "./ipaApps.js";
import { MONO } from "../../shared/monoFont.js";

const PAGE = 4096;
const ROW = 16;

/**
 * Bytes of any file, 16 to a row, a page (4 KB) at a time. Tap a row to
 * change its bytes (same count, so nothing moves). For code files the
 * change runs after a new install through SwiftIPA.
 */
function HexView({ uri, onChanged }) {
  const [page, setPage] = useState(0);
  const [data, setData] = useState(null); // { bytes, size, offset }
  const [edit, setEdit] = useState(null); // { row, text }
  const load = useCallback(() => {
    readBytes(uri, page * PAGE, PAGE).then(setData).catch((e) => Alert.alert("", String(e?.message || e)));
  }, [uri, page]);
  useEffect(load, [load]);
  if (!data) return <ActivityIndicator style={{ marginTop: 20 }} color={T.accent} />;
  const pages = Math.max(1, Math.ceil(data.size / PAGE));
  const rows = [];
  for (let i = 0; i < data.bytes.length; i += ROW) rows.push(i);
  const ascii = (b) => Array.from(b, (c) => (c >= 32 && c < 127 ? String.fromCharCode(c) : ".")).join("");
  const save = async () => {
    const bytes = fromHex(edit.text);
    const want = Math.min(ROW, data.bytes.length - edit.row);
    if (!bytes || bytes.length !== want) return Alert.alert("", t("צריך בדיוק {0} בתים בהקסה (למשל 4f 6b)", want));
    await writeBytes(uri, data.offset + edit.row, bytes);
    setEdit(null);
    onChanged?.();
    load();
  };
  return (
    <View style={{ flex: 1 }}>
      <View style={styles.pager}>
        <TouchableOpacity disabled={page <= 0} onPress={() => setPage((p) => p - 1)} hitSlop={8}>
          <Ionicons name="chevron-forward" size={20} color={page > 0 ? T.accent : T.border} />
        </TouchableOpacity>
        <Text style={styles.sub}>{t("עמוד {0} מתוך {1}", page + 1, pages)}</Text>
        <TouchableOpacity disabled={page >= pages - 1} onPress={() => setPage((p) => p + 1)} hitSlop={8}>
          <Ionicons name="chevron-back" size={20} color={page < pages - 1 ? T.accent : T.border} />
        </TouchableOpacity>
      </View>
      {edit ? (
        <View style={styles.hexEdit}>
          <Text style={styles.sub}>{(data.offset + edit.row).toString(16).padStart(8, "0")}</Text>
          <TextInput
            style={[styles.hexInput, { fontFamily: MONO }]}
            value={edit.text}
            onChangeText={(text) => setEdit((e) => ({ ...e, text }))}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <View style={{ flexDirection: "row", gap: 16 }}>
            <TouchableOpacity onPress={save}><Text style={styles.done}>{t("שמירה")}</Text></TouchableOpacity>
            <TouchableOpacity onPress={() => setEdit(null)}><Text style={styles.done}>{t("ביטול")}</Text></TouchableOpacity>
          </View>
        </View>
      ) : null}
      <FlatList
        data={rows}
        keyExtractor={(r) => String(r)}
        renderItem={({ item: r }) => {
          const b = data.bytes.subarray(r, r + ROW);
          return (
            <TouchableOpacity onPress={() => setEdit({ row: r, text: toHex(b) })} style={styles.hexRow}>
              <Text style={[styles.hexText, { fontFamily: MONO, color: T.textSecondary }]}>{(data.offset + r).toString(16).padStart(8, "0")}</Text>
              <Text style={[styles.hexText, { fontFamily: MONO, flex: 1 }]}>{toHex(b)}</Text>
              <Text style={[styles.hexText, { fontFamily: MONO, color: T.textSecondary }]}>{ascii(b)}</Text>
            </TouchableOpacity>
          );
        }}
      />
    </View>
  );
}

const TEXT = /\.(json|js|mjs|cjs|jsx|ts|tsx|html?|css|xml|txt|md|svg|csv|yml|yaml|ini|cfg|conf|sh|lua|py|entitlements|xcconfig|map)$/i;
const PLIST = /\.(plist|strings|stringsdict)$/i;
const IMAGE = /\.(png|jpe?g|gif|webp|heic|bmp)$/i;
const MAX_TEXT = 3 * 1024 * 1024;

const LANG = (name) => {
  const ext = (name.split(".").pop() || "").toLowerCase();
  if (["js", "mjs", "cjs"].includes(ext)) return "js";
  if (["ts", "tsx"].includes(ext)) return "ts";
  if (ext === "jsx") return "jsx";
  if (ext === "html" || ext === "htm") return "html";
  if (ext === "py") return "python";
  if (ext === "lua") return "lua";
  return "json";
};

const sizeText = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n > 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`);

export default function IpaFiles({ visible, app, onClose, onChanged }) {
  const insets = useSafeAreaInsets();
  const root = app ? absUri(app.appPath) : "";
  const [dir, setDir] = useState(""); // relative to the app folder
  const [items, setItems] = useState([]);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(null); // { name, uri, kind: "text"|"plist"|"image"|"other", code?, binary?, size }
  const [hex, setHex] = useState(false);

  const here = (name = "") => `${root}${dir ? `${dir}/` : ""}${name}`;

  const list = useCallback(async () => {
    if (!root) return;
    try {
      const names = await FileSystem.readDirectoryAsync(here());
      const out = [];
      for (const name of names) {
        const info = await FileSystem.getInfoAsync(here(name));
        out.push({ name, dir: !!info.isDirectory, size: info.size || 0 });
      }
      out.sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name) : a.dir ? -1 : 1));
      setItems(out);
    } catch {
      setItems([]);
    }
  }, [root, dir]);

  useEffect(() => {
    if (visible) list();
  }, [visible, list]);
  useEffect(() => {
    if (!visible) {
      setDir("");
      setOpen(null);
    }
    setHex(false);
  }, [visible]);

  const isCode = (name) => {
    const top = dir.split("/")[0];
    return name === app?.executable || top === "Frameworks" || top === "PlugIns" || /\.(dylib|so)$/i.test(name);
  };

  const openItem = async (it) => {
    if (it.dir) {
      setDir(dir ? `${dir}/${it.name}` : it.name);
      return;
    }
    const uri = here(it.name);
    if (PLIST.test(it.name) || it.name === "Info.plist") {
      const res = await readPlist(plain(uri));
      if (res?.ok) return setOpen({ name: it.name, uri, kind: "plist", code: res.json, binary: res.binary, size: it.size });
    }
    if (TEXT.test(it.name) && it.size <= MAX_TEXT) {
      try {
        const code = await FileSystem.readAsStringAsync(uri);
        return setOpen({ name: it.name, uri, kind: "text", code, size: it.size });
      } catch {}
    }
    if (IMAGE.test(it.name)) return setOpen({ name: it.name, uri, kind: "image", size: it.size });
    setOpen({ name: it.name, uri, kind: "other", size: it.size });
  };

  const saveText = async (code) => {
    if (!open) return;
    if (open.kind === "plist") {
      const res = await writePlist(plain(open.uri), code, open.binary);
      if (!res?.ok) return Alert.alert(t("לא נשמר"), String(res?.error || ""));
    } else {
      await FileSystem.writeAsStringAsync(open.uri, code);
    }
    setOpen((o) => (o ? { ...o, code } : o));
    onChanged?.();
  };

  const pickInto = async (target) => {
    const res = await DocumentPicker.getDocumentAsync({ type: "*/*", copyToCacheDirectory: true });
    if (res.canceled) return null;
    const asset = (res.assets || [res])[0];
    const dest = target || here(asset.name);
    setBusy(true);
    try {
      await FileSystem.deleteAsync(dest, { idempotent: true });
      await FileSystem.copyAsync({ from: asset.uri, to: dest });
    } finally {
      setBusy(false);
    }
    onChanged?.();
    return dest;
  };

  const replace = async () => {
    if (!open) return;
    const name = open.name;
    const code = isCode(name);
    const done = await pickInto(open.uri);
    if (!done) return;
    setOpen(null);
    list();
    Alert.alert(t("הקובץ הוחלף"), code ? t("זה קובץ קוד: צריך להתקין שוב דרך SwiftIPA כדי שהשינוי ירוץ.") : t("השינוי יופיע בפעם הבאה שהאפליקציה נפתחת."));
  };

  const remove = (it) => {
    Alert.alert(t("למחוק את {0}?", it.name), t("אי אפשר לבטל."), [
      { text: t("ביטול"), style: "cancel" },
      {
        text: t("מחיקה"),
        style: "destructive",
        onPress: async () => {
          await FileSystem.deleteAsync(here(it.name), { idempotent: true });
          onChanged?.();
          list();
        },
      },
    ]);
  };

  const share = async () => {
    if (open && (await Sharing.isAvailableAsync())) await Sharing.shareAsync(open.uri);
  };

  if (!app) return null;
  const crumbs = dir ? dir.split("/") : [];

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => (open ? setOpen(null) : onClose())}>
      <View style={[styles.sheet, { paddingBottom: insets.bottom }]}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => (open ? (setOpen(null), setHex(false)) : onClose())} hitSlop={10} style={{ width: 60 }}>
            <Text style={styles.done}>{open ? t("חזרה") : t("סגירה")}</Text>
          </TouchableOpacity>
          <Text style={styles.title} numberOfLines={1}>{open ? open.name : t("הקבצים של {0}", app.name)}</Text>
          <TouchableOpacity onPress={() => (open ? replace() : pickInto().then(list))} hitSlop={10} style={{ width: 60, alignItems: "flex-start" }}>
            <Text style={styles.done}>{open ? t("החלפה") : t("הוספה")}</Text>
          </TouchableOpacity>
        </View>
        {busy ? <ActivityIndicator style={{ marginTop: 12 }} color={T.accent} /> : null}

        {open ? (
          <View style={{ flex: 1 }}>
            {hex ? (
              <HexView uri={open.uri} onChanged={onChanged} />
            ) : open.kind === "text" || open.kind === "plist" ? (
              <CodeEditor value={open.code} onCommit={saveText} lang={open.kind === "plist" ? "json" : LANG(open.name)} title={open.name} embedded />
            ) : open.kind === "image" ? (
              <View style={styles.center}>
                <Image source={{ uri: open.uri }} style={{ width: 220, height: 220 }} resizeMode="contain" />
                <Text style={styles.sub}>{sizeText(open.size)}</Text>
              </View>
            ) : (
              <View style={styles.center}>
                <Ionicons name={isCode(open.name) ? "hardware-chip-outline" : "document-outline"} size={48} color={T.textSecondary} />
                <Text style={styles.sub}>{sizeText(open.size)}</Text>
                <Text style={styles.hint}>
                  {isCode(open.name)
                    ? t("קובץ קוד של האפליקציה. אפשר להחליף אותו בקובץ אחר; אחר כך מתקינים שוב דרך SwiftIPA.")
                    : t("אי אפשר לערוך את הקובץ הזה כאן. אפשר להחליף אותו בקובץ אחר או לשתף אותו.")}
                </Text>
              </View>
            )}
            <View style={styles.bar}>
              {ipaExtras() ? (
                <TouchableOpacity style={styles.barBtn} onPress={() => setHex((h) => !h)}>
                  <Ionicons name="code-working-outline" size={18} color={T.accent} />
                  <Text style={styles.barText}>{hex ? t("תצוגה רגילה") : t("הקסה")}</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity style={styles.barBtn} onPress={share}>
                <Ionicons name="share-outline" size={18} color={T.accent} />
                <Text style={styles.barText}>{t("שיתוף")}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.barBtn} onPress={replace}>
                <Ionicons name="swap-horizontal-outline" size={18} color={T.accent} />
                <Text style={styles.barText}>{t("החלפה בקובץ אחר")}</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <ScrollView contentContainerStyle={styles.body}>
            <View style={styles.crumbs}>
              <TouchableOpacity onPress={() => setDir("")}>
                <Text style={styles.crumb}>{app.name}</Text>
              </TouchableOpacity>
              {crumbs.map((c, i) => (
                <TouchableOpacity key={i} onPress={() => setDir(crumbs.slice(0, i + 1).join("/"))}>
                  <Text style={styles.crumb}>{` / ${c}`}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={styles.card}>
              {dir ? (
                <TouchableOpacity style={[styles.row, styles.rowBorder]} onPress={() => setDir(crumbs.slice(0, -1).join("/"))}>
                  <Ionicons name="arrow-up-outline" size={20} color={T.accent} />
                  <Text style={styles.rowLabel}>..</Text>
                </TouchableOpacity>
              ) : null}
              {items.map((it, i) => (
                <TouchableOpacity
                  key={it.name}
                  style={[styles.row, i < items.length - 1 && styles.rowBorder]}
                  onPress={() => openItem(it)}
                  onLongPress={() => remove(it)}
                >
                  <Ionicons
                    name={it.dir ? "folder-outline" : IMAGE.test(it.name) ? "image-outline" : isCode(it.name) ? "hardware-chip-outline" : "document-text-outline"}
                    size={20}
                    color={it.dir ? T.accent : T.textSecondary}
                  />
                  <Text style={[styles.rowLabel, { flex: 1 }]} numberOfLines={1}>{it.name}</Text>
                  {!it.dir ? <Text style={styles.sub}>{sizeText(it.size)}</Text> : <Ionicons name="chevron-back" size={16} color={T.textSecondary} />}
                </TouchableOpacity>
              ))}
              {!items.length ? <Text style={[styles.sub, { padding: 14 }]}>{t("התיקייה ריקה")}</Text> : null}
            </View>
            <Text style={styles.hint}>{t("לחיצה ארוכה על קובץ מוחקת אותו. תמונות, טקסטים והגדרות משתנים בפתיחה הבאה; קובצי קוד צריכים התקנה חוזרת דרך SwiftIPA.")}</Text>
          </ScrollView>
        )}
      </View>
    </Modal>
  );
}

const styles = themedStyles(() =>
  StyleSheet.create({
    sheet: { flex: 1, backgroundColor: T.bg },
    header: {
      flexDirection: "row-reverse",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 16,
      paddingVertical: 14,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: T.border,
    },
    title: { color: T.text, fontSize: 17, fontWeight: "700", flex: 1, textAlign: "center" },
    done: { color: T.accent, fontSize: 16, fontWeight: "600" },
    body: { padding: 16, paddingBottom: 40 },
    crumbs: { flexDirection: "row-reverse", flexWrap: "wrap", marginBottom: 10 },
    crumb: { color: T.accent, fontSize: 13 },
    card: { backgroundColor: T.cardBg, borderRadius: 14, overflow: "hidden" },
    row: { flexDirection: "row-reverse", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
    rowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: T.border },
    rowLabel: { color: T.text, fontSize: 15, textAlign: "right" },
    sub: { color: T.textSecondary, fontSize: 12, textAlign: "right" },
    hint: { color: T.textSecondary, fontSize: 12, marginTop: 10, textAlign: "center", paddingHorizontal: 16 },
    center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10 },
    bar: { flexDirection: "row-reverse", justifyContent: "space-around", paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: T.border },
    barBtn: { flexDirection: "row-reverse", alignItems: "center", gap: 6, padding: 6 },
    barText: { color: T.accent, fontSize: 14, fontWeight: "600" },
    pager: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 18, paddingVertical: 8 },
    hexRow: { flexDirection: "row", gap: 8, paddingHorizontal: 10, paddingVertical: 3 },
    hexText: { color: T.text, fontSize: 11 },
    hexEdit: { padding: 10, gap: 6, backgroundColor: T.cardBg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: T.border, alignItems: "center" },
    hexInput: { alignSelf: "stretch", color: T.text, backgroundColor: T.bg, borderRadius: 8, padding: 8, fontSize: 13 },
  }),
);
