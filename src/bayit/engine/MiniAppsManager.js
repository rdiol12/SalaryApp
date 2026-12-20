/**
 * "My apps" (side menu): the mini apps users build with the engine.
 *
 * List: open an app, make a new one, or load app files (from Files, or
 *   shared by someone).
 * One app: name, emoji and color; its design (colors, light/dark, font,
 *   text size, corners) and behavior; its screens (the layout editor);
 *   its code modules, each checked for syntax; its data; sharing; and
 *   "Add to home screen" with the app's own icon, the emoji, or a photo.
 *
 * Changes are kept in a draft until Save. Save stores the app (also as
 * files on the phone) and offers to add its home screen icon.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Modal, View, ScrollView, TouchableOpacity, TextInput, Switch, Alert, StyleSheet, Platform, Image } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import Text from "../../shared/i18n/Text";
import Ionicons from "../../shared/i18n/Ionicons";
import { darkTheme as T, themedStyles, flip } from "../../shared/theme.js";
import { t } from "../../shared/i18n";
import { isKnownBlockType } from "./registry.js";
import {
  createMiniApp,
  MINI_APP_COLORS,
  MINI_APP_EMOJIS,
  CODE_LANGS,
  langLabel,
  cleanModuleName,
  setModule,
  removeModule,
  EXAMPLE_MODULES,
  appsFromFiles,
  langFromFileName,
  miniAppLink,
} from "./miniApps.js";
import { FONTS, THEME_COLORS, cleanTheme, themeOverrideOf } from "./miniAppTheme.js";
import { shareMiniAppFile, pickTextFiles, pickPackageFiles, MINI_APPS_DIR } from "./miniAppFiles.js";
import { installPackage, installManifest, removePackage, parsePatches, missingFrom, npmGetter, parseSpec, sizeOf, NeedsBuildError, buildListText } from "./packages.js";
import { nativeVersions } from "./native/nativeBridge.js";
import { pluginsSupported, pluginsUnsupportedReason, listPlugins, installPluginFile, removePlugin, pluginSignature, loadPlugin, callPlugin } from "./native/pluginStore.js";
import { pickPluginFiles } from "./miniAppFiles.js";
import { loadAppPackages, saveAppPackages, packageList } from "./appPackages.js";
import { cleanPatches, buildMiniAppFile } from "./miniApps.js";
import { encodeAppQr, createAppQrCollector } from "./qr.js";
import { QrShowModal, QrScanModal } from "./editor/QrModals.js";
import {
  addToHomeScreen,
  homeScreenMethod,
  originalIconBase64,
  shareLinkForShortcuts,
  openShortcutsApp,
  profileSteps,
  PROFILE_STEPS,
  openSettingsApp,
  SHORTCUTS_STEPS,
  IPHONE_STEPS,
  copyLink,
  shareIconPicture,
} from "./homeScreen.js";
import { plainIconBase64 } from "./iconPng.js";
import IconMaker, { notifyIconKey } from "./AppIconMaker.js";
import { notificationsAllowed, saveAppNotificationIcon, sendAppNotification, writeNotifyIconKey } from "./appNotifications.js";
import { cancelAppNotifications } from "./phoneActions.js";
import CodeEditor from "./editor/CodeEditor.js";
import AppWorkspace from "./editor/AppWorkspace.js";
import { exampleReact } from "./blocks/reactApp.js";
import { EXAMPLE_APPS } from "./examples.generated.js";
import { useScriptHost } from "./scripts/ScriptHost.js";

// ---------- small pieces ----------

const AppTile = ({ app, size = 44 }) => (
  <View
    style={{
      width: size,
      height: size,
      borderRadius: size * 0.24,
      backgroundColor: app.color || T.accent,
      alignItems: "center",
      justifyContent: "center",
    }}
  >
    <Text style={{ fontSize: size * 0.55 }}>{app.emoji || "📱"}</Text>
  </View>
);

const Chips = ({ items, selected, onSelect }) => (
  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
    {items.map((it) => {
      const on = it.key === selected;
      return (
        <TouchableOpacity key={String(it.key)} onPress={() => onSelect(it.key)} style={[styles.chip, on && styles.chipOn]}>
          <Text style={[styles.chipText, on && styles.chipTextOn, it.fontFamily ? { fontFamily: it.fontFamily } : null]}>{it.label}</Text>
        </TouchableOpacity>
      );
    })}
  </ScrollView>
);

const ColorDots = ({ colors, selected, onSelect, allowNone }) => (
  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
    {allowNone ? (
      <TouchableOpacity onPress={() => onSelect("")} style={[styles.dot, styles.dotNone, !selected && styles.dotOn]}>
        <Ionicons name="ban-outline" size={16} color={T.textSecondary} />
      </TouchableOpacity>
    ) : null}
    {colors.map((c) => (
      <TouchableOpacity
        key={c}
        onPress={() => onSelect(c)}
        style={[styles.dot, { backgroundColor: c }, selected === c && styles.dotOn]}
        accessibilityLabel={c}
      />
    ))}
  </ScrollView>
);

const Row = ({ icon, label, sub, onPress, color, last, right }) => (
  <TouchableOpacity style={[styles.row, !last && styles.rowBorder]} onPress={onPress} disabled={!onPress}>
    {icon ? <Ionicons name={icon} size={20} color={color || T.accent} /> : null}
    {sub ? (
      <View style={{ flex: 1 }}>
        <Text style={styles.rowLabel} numberOfLines={1}>{label}</Text>
        <Text style={styles.sub}>{sub}</Text>
      </View>
    ) : (
      <Text style={[styles.rowLabel, color ? { color } : null]} numberOfLines={1}>
        {label}
      </Text>
    )}
    {right || (onPress ? <Ionicons name="chevron-back" size={16} color={T.textSecondary} /> : null)}
  </TouchableOpacity>
);

const Field = ({ label, children, hint }) => (
  <View style={{ gap: 6 }}>
    <Text style={styles.fieldLabel}>{label}</Text>
    {children}
    {hint ? <Text style={styles.hint}>{hint}</Text> : null}
  </View>
);

// ---------- the home screen sheet ----------

/**
 * Adds an app's icon to the phone's home screen. Also used by בית's home
 * screen (long-press on a tile, and the one-time question when an app is
 * first opened): fixedIcon is an app's own picture (the salary app's),
 * with no choice of icon; autoAdd starts adding as soon as it opens, so
 * the phone's own prompt (Android) or share sheet (iPhone) comes up by itself.
 */
export function HomeScreenSheet({ app, visible, onClose, onAdded, fixedIcon, autoAdd }) {
  const insets = useSafeAreaInsets();
  const [iconKind, setIconKind] = useState("emoji"); // emoji | original | photo
  const [photo, setPhoto] = useState(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null); // method used
  const maker = useRef(null);
  const method = homeScreenMethod();

  useEffect(() => {
    if (visible) {
      setDone(null);
      setBusy(false);
    }
  }, [visible]);

  // Starts by itself once the sheet is up (and the emoji picture is drawn).
  useEffect(() => {
    // iPhone: the steps come first (the button leaves for Shortcuts).
    if (!visible || !autoAdd || method === "needsBuild" || method === "shortcuts") return undefined;
    const timer = setTimeout(() => add(), 600);
    return () => clearTimeout(timer);
  }, [visible, autoAdd]);

  const pickPhoto = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.6,
      base64: true,
    });
    if (!r.canceled && r.assets?.[0]?.base64) {
      setPhoto(r.assets[0]);
      setIconKind("photo");
    }
  };

  const iconBase64 = async () => {
    if (fixedIcon) return fixedIcon;
    if (iconKind === "original") return originalIconBase64();
    if (iconKind === "photo" && photo?.base64) return photo.base64;
    return maker.current ? maker.current.capture() : plainIconBase64(app.color);
  };

  const add = async () => {
    setBusy(true);
    try {
      const icon = await iconBase64();
      const r = await addToHomeScreen(app, icon);
      setDone(r.method);
      if (r.ok) onAdded?.(icon);
      else if (r.method === "pin") Alert.alert("", t("מסך הבית של הטלפון לא מאפשר להוסיף אייקונים. אפשר להשתמש בקיצור דרך במקום."));
    } catch (e) {
      Alert.alert(t("שגיאה"), String(e?.message || e));
    }
    setBusy(false);
  };

  const iconChoices = [
    { key: "emoji", label: t("האימוג'י והצבע") },
    { key: "original", label: t("האייקון של בית") },
    { key: "photo", label: photo ? t("התמונה שבחרתם") : t("תמונה מהגלריה…") },
  ];

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[styles.sheet, { paddingBottom: insets.bottom }]}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} hitSlop={10}>
            <Text style={styles.done}>{t("סגירה")}</Text>
          </TouchableOpacity>
          <Text style={styles.title}>{t("אייקון למסך הבית")}</Text>
          <View style={{ width: 50 }} />
        </View>
        <ScrollView contentContainerStyle={styles.body}>
          <View style={[styles.card, { padding: 16, alignItems: "center", gap: 10 }]}>
            {fixedIcon ? (
              <View style={{ width: 72, height: 72, borderRadius: 17, overflow: "hidden" }}>
                <ImageView uri={`data:image/png;base64,${fixedIcon}`} />
              </View>
            ) : iconKind === "photo" && photo?.uri ? (
              <View style={{ width: 72, height: 72, borderRadius: 17, overflow: "hidden" }}>
                <ImageView uri={photo.uri} />
              </View>
            ) : iconKind === "original" ? (
              <View style={{ width: 72, height: 72, borderRadius: 17, overflow: "hidden" }}>
                <ImageView uri={`data:image/png;base64,${originalIconBase64()}`} />
              </View>
            ) : (
              <AppTile app={app} size={72} />
            )}
            <Text style={{ color: T.text, fontSize: 14 }}>{app.name}</Text>
          </View>
          {fixedIcon ? null : (
            <Field label={t("איזה אייקון")}>
              <Chips items={iconChoices} selected={iconKind} onSelect={(k) => (k === "photo" ? pickPhoto() : setIconKind(k))} />
            </Field>
          )}

          {method === "needsBuild" ? (
            <Text style={styles.warn}>
              {t("הגרסה המותקנת עוד לא יודעת להוסיף אייקונים. אחרי העדכון הבא של האפליקציה זה יעבוד. בינתיים אפשר להוסיף קיצור דרך עם הקישור:")}
            </Text>
          ) : null}

          {method !== "needsBuild" ? (
            <TouchableOpacity style={[styles.bigBtn, busy && { opacity: 0.6 }]} onPress={add} disabled={busy}>
              <Ionicons name="add-circle" size={20} color="#fff" />
              <Text style={styles.bigBtnText}>
                {method === "shortcuts" ? t("הוספה דרך קיצורים") : method === "pin" || (method === "profile" && profileSteps() !== PROFILE_STEPS) ? t("הוספה למסך הבית") : method === "profile" ? t("יצירת קובץ האייקון") : t("הורדת קובץ האייקון")}
              </Text>
            </TouchableOpacity>
          ) : null}

          {method === "profile" || method === "download" ? (
            <View style={[styles.card, { padding: 14, gap: 8 }]}>
              <Text style={styles.cardTitle}>{t("באייפון: התקנת האייקון")}</Text>
              {profileSteps().map((s, i) => (
                <Text key={i} style={styles.step}>{`${i + 1}. ${t(s)}`}</Text>
              ))}
              {done === "safari" ? (
                <TouchableOpacity onPress={openSettingsApp}>
                  <Text style={styles.link}>{t("פתיחת ההגדרות")}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}
          {method === "shortcuts" ? (
            <View style={[styles.card, { padding: 14, gap: 8 }]}>
              <Text style={styles.cardTitle}>{t("באייפון: אייקון דרך קיצורים")}</Text>
              {IPHONE_STEPS.map((s, i) => (
                <Text key={i} style={styles.step}>{`${i + 1}. ${t(s)}`}</Text>
              ))}
              <Text style={[styles.step, styles.mono]} selectable>{miniAppLink(app.id)}</Text>
              {done === "shortcuts" ? <Text style={styles.ok}>{t("הקישור הועתק.")}</Text> : null}
              <View style={flip({ flexDirection: "row-reverse", gap: 16, flexWrap: "wrap" })}>
                <TouchableOpacity onPress={() => copyLink(app).then(() => setDone("shortcuts"))}>
                  <Text style={styles.link}>{t("העתקת הקישור")}</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => iconBase64().then((b64) => shareIconPicture(app, b64)).catch(() => {})}>
                  <Text style={styles.link}>{t("שמירת תמונת האייקון")}</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : null}
          {done === "pin" ? <Text style={styles.ok}>{t("אשרו את ההוספה בחלון של הטלפון. האייקון יופיע במסך הבית.")}</Text> : null}

          {(Platform.OS !== "android" && method !== "shortcuts") || method === "needsBuild" ? (
            <View style={[styles.card, { padding: 14, gap: 8 }]}>
              <Text style={styles.cardTitle}>{t("דרך נוספת: אפליקציית קיצורים")}</Text>
              {SHORTCUTS_STEPS.map((s, i) => (
                <Text key={i} style={styles.step}>{`${i + 1}. ${t(s)}`}</Text>
              ))}
              <Text style={[styles.step, styles.mono]} selectable>{miniAppLink(app.id)}</Text>
              <View style={flip({ flexDirection: "row-reverse", gap: 16 })}>
                <TouchableOpacity onPress={() => shareLinkForShortcuts(app)}>
                  <Text style={styles.link}>{t("העתקת הקישור")}</Text>
                </TouchableOpacity>
                {Platform.OS === "ios" ? (
                  <TouchableOpacity onPress={openShortcutsApp}>
                    <Text style={styles.link}>{t("פתיחת קיצורים")}</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          ) : null}
        </ScrollView>
        <IconMaker ref={maker} app={app} />
      </View>
    </Modal>
  );
}

const ImageView = ({ uri }) => <Image source={{ uri }} style={{ width: "100%", height: "100%" }} />;

/**
 * Picked or opened files (see readOutsideFile) into new apps. With
 * intoApp, loose code files are returned as modules for the open app.
 */
export function importPicked(picked, { intoApp = false, now = Date.now() } = {}) {
  const apps = [];
  const modules = [];
  const problems = [];
  const loose = [];
  for (const f of picked) {
    if (f.zip) {
      const r = appsFromFiles(f.files, { name: f.name.replace(/\.zip$/i, ""), isKnownType: isKnownBlockType, now: now + apps.length });
      apps.push(...r.apps);
      problems.push(...r.problems.map((p) => `${p.file}: ${t(p.message)}`));
      if (!r.apps.length) modules.push(...r.modules);
      if (!r.apps.length && !r.modules.length && !r.problems.length) problems.push(t("{0}: אין בו אפליקציה", f.name));
    } else loose.push(f);
  }
  if (loose.length) {
    if (intoApp) {
      // Code goes into the open app; app files still become apps.
      for (const f of loose) {
        const lang = langFromFileName(f.name);
        if (lang) modules.push({ name: cleanModuleName(f.name), lang, code: f.text });
      }
      const r = appsFromFiles(loose.filter((f) => !langFromFileName(f.name)), { isKnownType: isKnownBlockType, now: now + apps.length });
      apps.push(...r.apps);
      problems.push(...r.problems.map((p) => `${p.file}: ${t(p.message)}`));
    } else {
      const r = appsFromFiles(loose, { isKnownType: isKnownBlockType, now: now + apps.length });
      apps.push(...r.apps);
      modules.push(...r.modules);
      problems.push(...r.problems.map((p) => `${p.file}: ${t(p.message)}`));
    }
  }
  for (const a of apps) {
    if (a.name === "אפליקציה חדשה") a.name = t(a.name);
  }
  return { apps, modules, problems };
}

// ---------- npm packages ----------

/**
 * The app's packages: install from npm (only when the user taps), from a
 * .tgz file, everything its package.json lists, and patch files.
 * The files are saved right away; the list (the app's package.json) is
 * saved on the app with onChange.
 */
function PackagesCard({ app, onChange }) {
  const [pkgs, setPkgs] = useState(null);
  const [spec, setSpec] = useState("");
  const [busy, setBusy] = useState(null);
  const [note, setNote] = useState(null);
  useEffect(() => {
    let live = true;
    loadAppPackages(app.id).then((p) => live && setPkgs(p));
    return () => {
      live = false;
    };
  }, [app.id]);
  const manifest = app.packages || {};
  const patches = app.patches || [];
  const native = useMemo(() => nativeVersions(), []);
  // Packages with Swift / Kotlin this app needs: they come with a build.
  const nativeWanted = app.nativePackages || {};
  const waiting = Object.fromEntries(Object.entries(nativeWanted).filter(([n]) => !native[n]));
  const missing = pkgs ? missingFrom(manifest, pkgs, native) : [];
  const addNative = (more) => onChange({ nativePackages: { ...nativeWanted, ...more } });
  const copyBuildList = async () => {
    const text = buildListText(waiting);
    try {
      await require("expo-clipboard").setStringAsync(text);
      setNote({ ok: t("הועתק: {0}. מדביקים בתיבה native_packages כשמתחילים בנייה.", text) });
    } catch (e) {
      setNote({ ok: text });
    }
  };
  const get = npmGetter((url, o) => fetch(url, o));
  const patchMap = () => parsePatches(patches.map((p) => p.text));

  const finish = async (next, nextManifest, message, nextPatches = patches) => {
    await saveAppPackages(app.id, next);
    setPkgs(next);
    onChange({ packages: nextManifest, patches: nextPatches, packagesAt: Date.now() });
    setNote(message);
  };
  const run = async (label, fn) => {
    setBusy(label);
    setNote(null);
    try {
      await fn();
    } catch (e) {
      setNote({ error: String(e?.message || e) });
    } finally {
      setBusy(null);
    }
  };
  const install = () =>
    run(spec, async () => {
      const { name, range } = parseSpec(spec);
      let r;
      try {
        r = await installPackage(spec, pkgs, get, null, { patches: patchMap(), native });
      } catch (e) {
        if (!(e instanceof NeedsBuildError)) throw e;
        setSpec("");
        addNative({ [e.pkg || name]: e.pkg === name ? range : e.range || "latest" });
        setNote({ ok: t("ל-{0} יש קוד Swift/Kotlin, אז היא נוספה לרשימה של הבנייה הבאה.", e.pkg || name) });
        return;
      }
      if (r.native) {
        setSpec("");
        addNative({ [name]: range });
        setNote({ ok: t("{0} כבר בגרסה הזו של בית ({1})", name, r.native) });
        return;
      }
      const version = r.packages[r.name].version;
      setSpec("");
      await finish(r.packages, { ...manifest, [name]: range === "latest" ? `^${version}` : range }, { ok: t("{0} {1} הותקנה. מעכשיו עובד גם בלי אינטרנט.", name, version) });
    });
  const installAll = () =>
    run("all", async () => {
      const r = await installManifest(manifest, pkgs, get, { patches: patchMap(), native });
      const nb = Object.keys(r.needsBuild).length ? { ...nativeWanted, ...r.needsBuild } : nativeWanted;
      await saveAppPackages(app.id, r.packages);
      setPkgs(r.packages);
      onChange({ packages: manifest, patches, nativePackages: nb, packagesAt: Date.now() });
      setNote(
        r.failed.length
          ? { error: r.failed.map((f) => `${f.name}: ${f.error}`).join("\n") }
          : { ok: Object.keys(r.needsBuild).length ? t("הותקן. {0} נוספו לרשימה של הבנייה הבאה.", Object.keys(r.needsBuild).join(", ")) : t("כל החבילות הותקנו") },
      );
    });
  const fromFiles = () =>
    run("file", async () => {
      const files = await pickPackageFiles();
      let next = pkgs;
      let nextManifest = manifest;
      let nextPatches = patches;
      const done = [];
      for (const f of files.filter((x) => x.text !== undefined)) {
        parsePatches([f.text]); // says now if it isn't a patch for a package
        nextPatches = cleanPatches([...nextPatches.filter((p) => p.name !== f.name), { name: f.name, text: f.text }]);
        done.push(f.name);
      }
      for (const f of files.filter((x) => x.bytes)) {
        const r = await installPackage(null, next, get, { bytes: f.bytes }, { patches: parsePatches(nextPatches.map((p) => p.text)) });
        next = r.packages;
        nextManifest = { ...nextManifest, [r.name]: r.packages[r.name].version };
        done.push(`${r.name} ${r.packages[r.name].version}`);
      }
      if (!done.length) throw new Error(t("בוחרים קובץ ‎.tgz (חבילה) או ‎.patch (תיקון)"));
      await finish(next, nextManifest, { ok: t("נוסף: {0}", done.join(", ")) }, nextPatches);
    });
  const remove = (name) =>
    run(name, async () => {
      const m = { ...manifest };
      delete m[name];
      await finish(removePackage(pkgs, name), m, null);
    });
  const removePatch = (name) => onChange({ patches: patches.filter((p) => p.name !== name), packagesAt: Date.now() });

  const list = packageList(pkgs).filter((p) => p.user || !manifest[p.name]);
  const users = list.filter((p) => p.user);
  const deps = list.length - users.length;
  return (
    <>
      <Text style={styles.groupTitle}>{t("חבילות")}</Text>
      <Text style={styles.hint}>
        {t("חבילות מ-npm, כמו ב-package.json. בית מוריד רק כשלוחצים \"התקנה\", מקמפל לבד, ואחר כך הכל עובד בלי אינטרנט. חבילה עם קוד Swift או Kotlin נכנסת לרשימה של הבנייה הבאה: מעתיקים את הרשימה לתיבה native_packages כשמתחילים בנייה.")}
      </Text>
      <View style={styles.card}>
        {Object.entries(manifest).map(([name, range]) => {
          const have = pkgs?.[name];
          return (
            <Row
              key={name}
              icon="cube-outline"
              label={name}
              sub={have ? t("{0} מותקנת (ביקשה {1})", have.version, range) : t("לא מותקנת (ביקשה {0})", range)}
              color={have ? undefined : T.red}
              right={
                <TouchableOpacity onPress={() => remove(name)} hitSlop={8} accessibilityLabel={t("הסרת {0}", name)}>
                  <Ionicons name="close-circle" size={20} color={T.textMuted} />
                </TouchableOpacity>
              }
            />
          );
        })}
        {Object.entries(nativeWanted).map(([name, range]) => (
          <Row
            key={`n-${name}`}
            icon="hardware-chip-outline"
            label={name}
            sub={native[name] ? t("Swift/Kotlin: בגרסה הזו ({0})", native[name]) : t("Swift/Kotlin: מחכה לבנייה הבאה (ביקשה {0})", range)}
            color={native[name] ? undefined : T.orange || T.red}
            right={
              <TouchableOpacity
                onPress={() => {
                  const n = { ...nativeWanted };
                  delete n[name];
                  onChange({ nativePackages: n });
                }}
                hitSlop={8}
                accessibilityLabel={t("הסרת {0}", name)}
              >
                <Ionicons name="close-circle" size={20} color={T.textMuted} />
              </TouchableOpacity>
            }
          />
        ))}
        {Object.keys(waiting).length ? (
          <Row icon="copy-outline" color={T.accent} label={t("העתקת הרשימה לבנייה ({0})", Object.keys(waiting).length)} onPress={copyBuildList} />
        ) : null}
        {deps > 0 ? <Row icon="git-branch-outline" label={t("ועוד {0} חבילות שהן צריכות", deps)} sub={t("{0} KB בסך הכל", Math.round(sizeOf(pkgs) / 1024))} /> : null}
        {missing.length ? (
          <Row icon="cloud-download-outline" color={T.accent} label={busy === "all" ? t("מתקין…") : t("התקנת מה שחסר ({0})", missing.length)} onPress={busy ? undefined : installAll} />
        ) : null}
        <View style={[flip({ flexDirection: "row-reverse", alignItems: "center", gap: 8 }), { padding: 12 }]}>
          <TextInput
            style={[styles.input, { flex: 1, minWidth: 0, textAlign: "left" }]}
            value={spec}
            onChangeText={setSpec}
            placeholder="date-fns@^4"
            placeholderTextColor={T.textPlaceholder}
            autoCapitalize="none"
            autoCorrect={false}
            onSubmitEditing={() => spec.trim() && !busy && install()}
            accessibilityLabel={t("שם החבילה")}
          />
          <TouchableOpacity style={[styles.smallBtn, { paddingHorizontal: 14, flexShrink: 0 }, (!spec.trim() || busy) && { opacity: 0.5 }]} onPress={() => spec.trim() && !busy && install()}>
            <Ionicons name="download-outline" size={16} color="#fff" />
            <Text style={styles.smallBtnText}>{busy && busy !== "all" && busy !== "file" ? t("מתקין…") : t("התקנה")}</Text>
          </TouchableOpacity>
        </View>
        {patches.map((p) => (
          <Row
            key={p.name}
            icon="bandage-outline"
            label={p.name}
            sub={t("תיקון לחבילות: {0}", Object.keys(safePatches(p.text)).join(", ") || "?")}
            right={
              <TouchableOpacity onPress={() => removePatch(p.name)} hitSlop={8} accessibilityLabel={t("הסרת {0}", p.name)}>
                <Ionicons name="close-circle" size={20} color={T.textMuted} />
              </TouchableOpacity>
            }
          />
        ))}
        <Row icon="folder-open-outline" label={busy === "file" ? t("מתקין…") : t("מקובץ: חבילה (.tgz) או תיקון (.patch)")} onPress={busy ? undefined : fromFiles} last />
      </View>
      {note ? <Text style={[styles.hint, { color: note.error ? T.red : T.green, marginTop: 6 }]}>{note.error || note.ok}</Text> : null}
    </>
  );
}
const safePatches = (text) => {
  try {
    return parsePatches([text]);
  } catch (e) {
    return {};
  }
};

// ---------- compiled plugins (Swift / Kotlin) ----------

/**
 * Plugins SalaryApp loads while it runs, without a new build: a Swift
 * .dylib on iPhone (signed with the same certificate as SalaryApp) or a
 * Kotlin .jar on Android. Apps call them with api.plugin(name, input).
 */
function PluginsScreen({ onBack }) {
  const [list, setList] = useState([]);
  const [note, setNote] = useState(null);
  const [results, setResults] = useState({});
  const refresh = () => listPlugins().then(setList, () => setList([]));
  useEffect(() => {
    refresh();
  }, []);
  const add = async () => {
    setNote(null);
    try {
      const files = await pickPluginFiles();
      const done = [];
      for (const f of files) done.push((await installPluginFile(f.bytes)).name);
      if (done.length) setNote({ ok: t("נוסף: {0}", done.join(", ")) });
      refresh();
    } catch (e) {
      setNote({ error: String(e?.message || e) });
    }
  };
  const tryIt = async (p) => {
    setResults((r) => ({ ...r, [p.name]: "…" }));
    try {
      const { info } = await loadPlugin(p.name);
      const method = info?.methods?.[0];
      const out = await callPlugin(p.name, method ? { method } : {});
      setResults((r) => ({ ...r, [p.name]: JSON.stringify(out, null, 1) }));
    } catch (e) {
      setResults((r) => ({ ...r, [p.name]: { error: String(e?.message || e) } }));
    }
  };
  const supported = pluginsSupported();
  return (
    <ScrollView contentContainerStyle={styles.body}>
      <TouchableOpacity onPress={onBack} hitSlop={8}>
        <Text style={styles.done}>{t("חזרה")}</Text>
      </TouchableOpacity>
      <Text style={styles.hint}>
        {t("קוד מקומפל ב-Swift (iPhone) או Kotlin (Android) שנטען בלי גרסה חדשה של בית. אפליקציות קוראות לו עם api.plugin(\"שם\", ערכים). ב-iPhone התוסף צריך להיות חתום באותה תעודה כמו בית, כמו ב-LiveContainer.")}
      </Text>
      {!supported ? <Text style={[styles.hint, { color: T.red }]}>{pluginsUnsupportedReason()}</Text> : null}
      <View style={styles.card}>
        {list.map((p) => {
          const sig = pluginSignature(p.path);
          const res = results[p.name];
          return (
            <View key={p.name} style={[styles.rowBorder, { padding: 12, gap: 6 }]}>
              <View style={flip({ flexDirection: "row-reverse", alignItems: "center", gap: 10 })}>
                <Ionicons name="hardware-chip-outline" size={22} color={T.accent} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowLabel}>{`${p.name} ${p.version}`}</Text>
                  {p.description ? <Text style={styles.sub}>{p.description}</Text> : null}
                  <Text style={[styles.sub, { color: sig.check === "ok" ? T.green : sig.check === "unknown" ? T.textSecondary : T.red }]}>
                    {sig.check === "ok"
                      ? t("חתום כמו בית")
                      : sig.check === "otherTeam"
                        ? t("חתום בתעודה אחרת ({0}, בית: {1})", sig.fileTeam, sig.appTeam)
                        : sig.check === "unsigned"
                          ? t("לא חתום: iPhone לא יטען אותו")
                          : t("אי אפשר לבדוק את החתימה")}
                  </Text>
                </View>
                <TouchableOpacity onPress={() => tryIt(p)} hitSlop={8} accessibilityLabel={t("ניסיון")}>
                  <Ionicons name="play-circle" size={28} color={T.accent} />
                </TouchableOpacity>
                <TouchableOpacity onPress={() => removePlugin(p.name).then(refresh)} hitSlop={8} accessibilityLabel={t("הסרת {0}", p.name)}>
                  <Ionicons name="trash-outline" size={20} color={T.textMuted} />
                </TouchableOpacity>
              </View>
              {res ? (
                <Text style={[styles.sub, { textAlign: "left", fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace", color: res.error ? T.red : T.text }]}>
                  {res.error || res}
                </Text>
              ) : null}
            </View>
          );
        })}
        <Row icon="folder-open-outline" label={t("הוספת תוסף (.salaryplugin)")} onPress={add} last />
      </View>
      {note ? <Text style={[styles.hint, { color: note.error ? T.red : T.green, marginTop: 6 }]}>{note.error || note.ok}</Text> : null}
      <Text style={styles.hint}>{t("תוספים נבנים מהתיקייה native-plugins במאגר, בפעולה \"Build native plugin\" ב-GitHub.")}</Text>
    </ScrollView>
  );
}

// ---------- a code module ----------

function ModuleEditor({ app, mod, onSave, onDelete, onClose }) {
  const host = useScriptHost();
  const [name, setName] = useState(mod.name);
  const [lang, setLang] = useState(mod.lang || "js");
  const [code, setCode] = useState(mod.code || "");
  // What is in the editor right now, saved or not: checked as you type.
  const [typed, setTyped] = useState(code);
  const [status, setStatus] = useState(null); // { ok } | { error, line }

  const others = (app.modules || []).filter((m) => m.name !== mod.name);
  const check = (text = typed, l = lang) =>
    host
      ? host.run("", { check: true, modules: [...others, { name: cleanModuleName(name) || "module", lang: l, code: text }] })
      : Promise.resolve({ ok: true });

  // Checks the syntax a moment after each change.
  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => {
      check().then((r) => {
        if (live) setStatus(r.ok ? { ok: true } : { error: r.error, line: r.line, module: r.module });
      });
    }, 500);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [typed, lang]);

  const save = async () => {
    const clean = cleanModuleName(name);
    if (!clean) return Alert.alert("", t("צריך שם למודול"));
    if (others.some((m) => m.name === clean)) return Alert.alert("", t("כבר יש מודול בשם הזה"));
    const r = await check();
    const doSave = () => onSave({ name: clean, lang, code: typed }, mod.name);
    if (!r.ok) {
      Alert.alert(t("יש שגיאת תחביר"), r.line ? t("שורה {0}: {1}", r.line, r.error) : r.error, [
        { text: t("תיקון"), style: "cancel" },
        { text: t("שמירה בכל זאת"), onPress: doSave },
      ]);
      return;
    }
    doSave();
  };

  return (
    <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
      <View style={flip({ flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center" })}>
        <TouchableOpacity onPress={onClose} hitSlop={10}>
          <Text style={styles.link}>{t("חזרה")}</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={save} style={styles.saveBtn}>
          <Text style={styles.saveText}>{t("שמירת המודול")}</Text>
        </TouchableOpacity>
      </View>
      <Field label={t("שם המודול")} hint={t("בסקריפטים: api.require(\"{0}\")", cleanModuleName(name) || "name")}>
        <TextInput style={[styles.input, styles.ltrInput]} value={name} onChangeText={setName} autoCapitalize="none" autoCorrect={false} />
      </Field>
      <Field label={t("שפה")}>
        <Chips
          items={CODE_LANGS.map((l) => ({ key: l.id, label: l.label }))}
          selected={lang}
          onSelect={(l) => {
            setLang(l);
            if (!typed.trim()) setCode(EXAMPLE_MODULES[l].replace(/\{name\}/g, cleanModuleName(name) || "name"));
          }}
        />
      </Field>
      <View style={[styles.status, status?.error ? styles.statusBad : styles.statusOk]}>
        <Ionicons name={status?.error ? "alert-circle" : "checkmark-circle"} size={18} color={status?.error ? T.red : T.green} />
        <Text style={[styles.statusText, { color: status?.error ? T.red : T.green }]} selectable>
          {status === null
            ? t("בודק תחביר…")
            : status.error
              ? status.line
                ? t("שגיאת תחביר בשורה {0}: {1}", status.line, status.error)
                : t("שגיאה: {0}", status.error)
              : t("התחביר תקין ✓")}
        </Text>
      </View>
      <CodeEditor
        value={code}
        lang={lang}
        title={`modules/${cleanModuleName(name) || "module"}`}
        modules={others}
        onCommit={setCode}
        onDraft={setTyped}
        onCheck={host ? (text) => check(text) : null}
        inputStyle={styles.input}
        previewStyle={styles.hint}
      />
      {onDelete ? (
        <TouchableOpacity
          onPress={() =>
            Alert.alert(t("מחיקת המודול"), t("למחוק את {0}?", mod.name), [
              { text: t("ביטול"), style: "cancel" },
              { text: t("מחיקה"), style: "destructive", onPress: onDelete },
            ])
          }
          style={{ alignSelf: "center", padding: 12 }}
        >
          <Text style={{ color: T.red, fontWeight: "700" }}>{t("מחיקת המודול")}</Text>
        </TouchableOpacity>
      ) : null}
    </ScrollView>
  );
}

// ---------- one app ----------

function AppDetail({ draft, setDraft, dirty, onSave, onDelete, onOpen, onEditScreens, onHomeScreen, store, onClearStore, onBack, onPackages, onTestNotification }) {
  const [moduleOpen, setModuleOpen] = useState(null); // module being edited, or {new:true}
  const [codeOpen, setCodeOpen] = useState(false); // the code workspace (all the app's files)
  const [qrCodes, setQrCodes] = useState(null); // the app as QR codes, being shown
  const showQr = () => {
    const codes = encodeAppQr(buildMiniAppFile(draft));
    if (!codes) {
      Alert.alert(t("האפליקציה גדולה מדי לקוד QR"), t("אפשר לשתף אותה בקובץ במקום."));
      return;
    }
    setQrCodes(codes);
  };
  const theme = cleanTheme(draft.theme);
  const behavior = draft.behavior || {};
  const setTheme = (patch) => setDraft({ ...draft, theme: { ...theme, ...patch } });
  const setBehavior = (patch) => setDraft({ ...draft, behavior: { ...behavior, ...patch } });
  const preview = themeOverrideOf(theme, draft.id)?.colors || {};
  const pages = draft.layout?.tabs || [];

  if (moduleOpen) {
    const isNew = !!moduleOpen.isNew;
    return (
      <ModuleEditor
        app={draft}
        mod={moduleOpen}
        onClose={() => setModuleOpen(null)}
        onDelete={isNew ? null : () => {
          setDraft(removeModule(draft, moduleOpen.name));
          setModuleOpen(null);
        }}
        onSave={(mod, oldName) => {
          const base = oldName && oldName !== mod.name ? removeModule(draft, oldName) : draft;
          setDraft(setModule(base, mod));
          setModuleOpen(null);
        }}
      />
    );
  }

  const newModuleName = () => {
    let n = 1;
    while ((draft.modules || []).some((m) => m.name === `module${n}`)) n += 1;
    return `module${n}`;
  };

  return (
    <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
      <View style={flip({ flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center" })}>
        <TouchableOpacity onPress={onBack} hitSlop={10}>
          <Text style={styles.link}>{t("כל האפליקציות")}</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={onSave} style={[styles.saveBtn, !dirty && { opacity: 0.5 }]}>
          <Text style={styles.saveText}>{t("שמירה")}</Text>
        </TouchableOpacity>
      </View>

      <View style={[styles.card, { padding: 14, gap: 12 }]}>
        <View style={flip({ flexDirection: "row-reverse", alignItems: "center", gap: 12 })}>
          <AppTile app={draft} size={56} />
          <TextInput
            style={[styles.input, { flex: 1, fontSize: 18, fontWeight: "700" }]}
            value={draft.name}
            onChangeText={(name) => setDraft({ ...draft, name: name.slice(0, 40) })}
            placeholder={t("שם האפליקציה")}
            placeholderTextColor={T.textPlaceholder}
          />
        </View>
        <Chips items={MINI_APP_EMOJIS.map((e) => ({ key: e, label: e }))} selected={draft.emoji} onSelect={(emoji) => setDraft({ ...draft, emoji })} />
        <ColorDots colors={MINI_APP_COLORS} selected={draft.color} onSelect={(color) => setDraft({ ...draft, color })} />
        <View style={flip({ flexDirection: "row-reverse", gap: 10 })}>
          <TouchableOpacity style={[styles.smallBtn, { flex: 1 }]} onPress={onOpen}>
            <Ionicons name="play" size={16} color="#fff" />
            <Text style={styles.smallBtnText}>{t("פתיחה")}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.smallBtn, styles.smallBtnAlt, { flex: 1 }]} onPress={onHomeScreen}>
            <Ionicons name="phone-portrait-outline" size={16} color={T.accent} />
            <Text style={[styles.smallBtnText, { color: T.accent }]}>{t("למסך הבית")}</Text>
          </TouchableOpacity>
        </View>
      </View>

      <Text style={styles.groupTitle}>{t("מסכים")}</Text>
      <View style={styles.card}>
        <Row icon="color-wand-outline" label={t("עריכת המסכים ({0})", pages.length)} onPress={onEditScreens} last />
      </View>

      <Text style={styles.groupTitle}>{t("עיצוב")}</Text>
      <View style={[styles.card, { padding: 14, gap: 14 }]}>
        <View style={[styles.preview, { backgroundColor: preview.bg || T.bg, borderRadius: (preview.radiusMd ?? T.radiusMd) + 4 }]}>
          <View style={{ backgroundColor: preview.cardBg || T.cardBg, borderRadius: preview.radiusMd ?? T.radiusMd, padding: 12, gap: 6 }}>
            <Text style={{ color: preview.text || T.text, fontWeight: "700", fontSize: 15 * theme.textScale, fontFamily: fontOf(theme.font) }}>
              {t("כך ייראה כרטיס")}
            </Text>
            <Text style={{ color: preview.textSecondary || T.textSecondary, fontSize: 13 * theme.textScale, fontFamily: fontOf(theme.font) }}>
              {t("טקסט משני, מספרים ₪1,234")}
            </Text>
            <View style={{ alignSelf: "flex-start", backgroundColor: preview.accent || T.accent, borderRadius: preview.radiusSm ?? T.radiusSm, paddingHorizontal: 12, paddingVertical: 6 }}>
              <Text style={{ color: preview.onAccent || "#fff", fontWeight: "700", fontSize: 13 * theme.textScale, fontFamily: fontOf(theme.font) }}>{t("כפתור")}</Text>
            </View>
          </View>
        </View>
        <Field label={t("מצב תצוגה")}>
          <Chips
            items={[
              { key: "app", label: t("כמו האפליקציה") },
              { key: "light", label: t("בהיר") },
              { key: "dark", label: t("כהה") },
            ]}
            selected={theme.mode}
            onSelect={(mode) => setTheme({ mode })}
          />
        </Field>
        <Field label={t("צבע ראשי")}>
          <ColorDots colors={THEME_COLORS} selected={theme.accent} onSelect={(accent) => setTheme({ accent })} allowNone />
        </Field>
        <Field label={t("רקע")}>
          <ColorDots colors={THEME_COLORS} selected={theme.bg} onSelect={(bg) => setTheme({ bg })} allowNone />
        </Field>
        <Field label={t("כרטיסים")}>
          <ColorDots colors={THEME_COLORS} selected={theme.card} onSelect={(card) => setTheme({ card })} allowNone />
        </Field>
        <Field label={t("טקסט")}>
          <ColorDots colors={THEME_COLORS} selected={theme.text} onSelect={(text) => setTheme({ text })} allowNone />
        </Field>
        <Field label={t("גופן")}>
          <Chips items={FONTS.map((f) => ({ key: f.id, label: t(f.label), fontFamily: fontOf(f.id) }))} selected={theme.font} onSelect={(font) => setTheme({ font })} />
        </Field>
        <Field label={t("גודל טקסט")}>
          <Chips
            items={[
              { key: 0.9, label: t("קטן") },
              { key: 1, label: t("רגיל") },
              { key: 1.15, label: t("גדול") },
              { key: 1.3, label: t("ענק") },
            ]}
            selected={theme.textScale}
            onSelect={(textScale) => setTheme({ textScale })}
          />
        </Field>
        <Field label={t("פינות")}>
          <Chips
            items={[
              { key: "sharp", label: t("חדות") },
              { key: "normal", label: t("רגילות") },
              { key: "round", label: t("עגולות") },
            ]}
            selected={theme.corners}
            onSelect={(corners) => setTheme({ corners })}
          />
        </Field>
      </View>

      <Text style={styles.groupTitle}>{t("התנהגות")}</Text>
      <View style={styles.card}>
        <Row
          label={t("שורת כותרת")}
          right={<Switch value={behavior.header !== false} onValueChange={(v) => setBehavior({ header: v })} trackColor={{ true: T.accent }} />}
        />
        {behavior.header === false ? (
          <Row
            label={t("כפתור קטן לחזרה לבית")}
            sub={t("בלעדיו יוצאים רק מהקוד (api.close()), כמו באפליקציה נפרדת")}
            right={<Switch value={behavior.closeButton !== false} onValueChange={(v) => setBehavior({ closeButton: v })} trackColor={{ true: T.accent }} />}
          />
        ) : null}
        <Row
          label={t("סרגל לשוניות (כשיש כמה מסכים)")}
          right={<Switch value={behavior.tabBar !== "hidden"} onValueChange={(v) => setBehavior({ tabBar: v ? "auto" : "hidden" })} trackColor={{ true: T.accent }} />}
        />
        <View style={{ padding: 12, gap: 6 }}>
          <Text style={styles.fieldLabel}>{t("נפתחת במסך")}</Text>
          <Chips
            items={pages.map((id) => ({ key: id, label: draft.layout.pages[id]?.tabLabel || draft.layout.pages[id]?.title || id }))}
            selected={behavior.startPage && pages.includes(behavior.startPage) ? behavior.startPage : pages[0]}
            onSelect={(startPage) => setBehavior({ startPage })}
          />
        </View>
      </View>

      <Text style={styles.groupTitle}>{t("הרשאות")}</Text>
      <View style={styles.card}>
        <Row
          icon="notifications-outline"
          label={t("התראות")}
          sub={
            notificationsAllowed(draft)
              ? t("מותר: ההתראות מופיעות עם השם והתמונה של {0}", draft.name || "")
              : t("כבוי. האפליקציה תשאל אם היא צריכה.")
          }
          right={
            <Switch
              value={notificationsAllowed(draft)}
              onValueChange={(v) => setDraft({ ...draft, permissions: { ...(draft.permissions || {}), notifications: v } })}
              trackColor={{ true: T.accent }}
            />
          }
        />
        {notificationsAllowed(draft) ? (
          <View style={[{ padding: 12, gap: 8 }, styles.rowBorder]}>
            <Text style={styles.fieldLabel}>{t("התמונה בהתראות")}</Text>
            <Chips
              items={[
                { key: "emoji", label: t("האימוג'י והצבע") },
                ...(draft.notifyPicture === "home" ? [{ key: "home", label: t("האייקון של מסך הבית") }] : []),
                { key: "photo", label: draft.notifyPicture === "photo" ? t("התמונה שבחרתם") : t("תמונה מהגלריה…") },
              ]}
              selected={draft.notifyPicture || "emoji"}
              onSelect={async (key) => {
                if (key !== "photo") return setDraft({ ...draft, notifyPicture: key });
                const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.6, base64: true });
                if (r.canceled || !r.assets?.[0]?.base64) return;
                try {
                  await saveAppNotificationIcon(draft.id, r.assets[0].base64);
                  setDraft({ ...draft, notifyPicture: "photo" });
                } catch (e) {
                  Alert.alert(t("שגיאה"), String(e?.message || e));
                }
              }}
            />
            <Text style={styles.hint}>
              {Platform.OS === "ios"
                ? t("באייפון התמונה היא הסמל הגדול של ההתראה, וסמל בית קטן בפינה שלה.")
                : t("באנדרואיד התמונה מופיעה כסמל הגדול של ההתראה, ולכל אפליקציה יש קטגוריה משלה בהגדרות ההתראות.")}
            </Text>
            <TouchableOpacity onPress={onTestNotification} hitSlop={6}>
              <Text style={styles.link}>{t("שליחת התראת ניסיון")}</Text>
            </TouchableOpacity>
          </View>
        ) : null}
        <Row
          icon="globe-outline"
          label={t("גישה לאינטרנט")}
          sub={
            draft.permissions?.internet === true
              ? t("מותר: api.fetch ותמונות מהאינטרנט עובדים")
              : t("כבוי. האפליקציה תשאל אם היא צריכה. בית עצמו תמיד בלי אינטרנט.")
          }
          right={
            <Switch
              value={draft.permissions?.internet === true}
              onValueChange={(v) => setDraft({ ...draft, permissions: { ...(draft.permissions || {}), internet: v } })}
              trackColor={{ true: T.accent }}
            />
          }
        />
        <Row
          icon="hardware-chip-outline"
          label={t("גישה ישירה לטלפון")}
          sub={
            draft.permissions?.native === true
              ? t("מותר: objc / java קוראים לקוד של הטלפון")
              : t("כבוי. האפליקציה תשאל אם היא צריכה. רק לאפליקציות שסומכים עליהן.")
          }
          right={
            <Switch
              value={draft.permissions?.native === true}
              onValueChange={(v) => setDraft({ ...draft, permissions: { ...(draft.permissions || {}), native: v } })}
              trackColor={{ true: T.accent }}
            />
          }
          last
        />
      </View>

      <Text style={styles.groupTitle}>{t("מודולי קוד")}</Text>
      <Text style={styles.hint}>{t("קבצי קוד משותפים לכל הסקריפטים של האפליקציה. התחביר נבדק בכל שינוי.")}</Text>
      <View style={styles.card}>
        <Row icon="code-slash" label={t("עורך הקוד: כל הקבצים של האפליקציה")} onPress={() => setCodeOpen(true)} />
        {(draft.modules || []).map((m) => (
          <Row
            key={m.name}
            icon="document-text-outline"
            label={`${m.name} · ${langLabel(m.lang)}`}
            onPress={() => setModuleOpen(m)}
          />
        ))}
        <Row
          icon="add-circle"
          label={t("מודול חדש")}
          onPress={() => {
            const name = newModuleName();
            setModuleOpen({ isNew: true, name, lang: "js", code: EXAMPLE_MODULES.js.replace(/\{name\}/g, name) });
          }}
          last
        />
      </View>

      <AppWorkspace visible={codeOpen} app={draft} onChange={setDraft} onClose={() => setCodeOpen(false)} />

      <PackagesCard app={draft} onChange={onPackages} />

      <Text style={styles.groupTitle}>{t("נתונים")}</Text>
      <View style={styles.card}>
        <Row
          icon="server-outline"
          label={t("{0} ערכים שמורים (api.store)", Object.keys(store || {}).length)}
          right={
            Object.keys(store || {}).length ? (
              <TouchableOpacity
                onPress={() =>
                  Alert.alert(t("מחיקת הנתונים"), t("למחוק את כל מה שהאפליקציה שמרה? המשמרות לא ייפגעו."), [
                    { text: t("ביטול"), style: "cancel" },
                    { text: t("מחיקה"), style: "destructive", onPress: onClearStore },
                  ])
                }
              >
                <Text style={{ color: T.red, fontWeight: "700" }}>{t("מחיקה")}</Text>
              </TouchableOpacity>
            ) : (
              <View />
            )
          }
          last
        />
      </View>

      <Text style={styles.groupTitle}>{t("קבצים")}</Text>
      <View style={styles.card}>
        <Row icon="share-outline" label={t("שיתוף האפליקציה בקובץ")} onPress={() => shareMiniAppFile(draft).catch((e) => Alert.alert(t("שגיאה"), String(e?.message || e)))} />
        <Row icon="qr-code-outline" label={t("שיתוף בקוד QR")} onPress={showQr} />
        <Row
          icon="trash-outline"
          color={T.red}
          label={t("מחיקת האפליקציה")}
          onPress={() => confirmDeleteApp(draft, onDelete)}
          last
        />
      </View>
      <QrShowModal
        visible={!!qrCodes}
        texts={qrCodes}
        title={draft.name}
        hint={t("בטלפון השני: האפליקציות שלי ← סריקת קוד QR, ומכוונים את המצלמה לקוד עד שכל החלקים נסרקים.")}
        onClose={() => setQrCodes(null)}
      />
    </ScrollView>
  );
}

/** Asks once, then deletes the app with everything it saved on the phone. */
export const confirmDeleteApp = (app, onDelete) => {
  const title = t("מחיקת האפליקציה");
  const message =
    t("למחוק את {0}? יימחקו גם הקוד, הנתונים, מסד הנתונים, התמונות שהיא שמרה והתזכורות שלה. אי אפשר לבטל את זה.", app.name) +
    "\n\n" +
    t("אייקון שהוספתם למסך הבית לא נמחק לבד: לוחצים עליו לחיצה ארוכה ← הסרה. ב-iPhone מוחקים גם את הפרופיל בהגדרות ← כללי ← VPN וניהול מכשירים.");
  // Alert does nothing on the web.
  if (Platform.OS === "web") {
    if (typeof window !== "undefined" && window.confirm(`${title}\n\n${message}`)) onDelete();
    return;
  }
  Alert.alert(
    title,
    message,
    [
      { text: t("ביטול"), style: "cancel" },
      { text: t("מחיקה"), style: "destructive", onPress: onDelete },
    ],
  );
};

const fontOf = (id) => {
  const f = FONTS.find((x) => x.id === id);
  if (!f) return undefined;
  return (Platform.OS === "android" ? f.android : Platform.OS === "ios" ? f.ios : null) || undefined;
};

// ---------- the sheet ----------

export default function MiniAppsManager({
  visible,
  onClose,
  apps,
  stores,
  initialAppId,
  onSaveApp,
  onDeleteApp,
  onClearStore,
  onOpenApp,
  onEditScreens,
  onAddApps,
}) {
  const [showExamples, setShowExamples] = useState(false);
  const [showPlugins, setShowPlugins] = useState(false);
  const [scanning, setScanning] = useState(false);
  const qrCollector = useRef(null);
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState(null);
  const [homeFor, setHomeFor] = useState(null);
  const [message, setMessage] = useState(null);
  const saved = useMemo(() => (draft ? apps.find((a) => a.id === draft.id) : null), [apps, draft?.id]);
  const dirty = !!draft && JSON.stringify(draft) !== JSON.stringify(saved || null);

  useEffect(() => {
    if (!visible) return;
    setMessage(null);
    const a = initialAppId ? apps.find((x) => x.id === initialAppId) : null;
    setDraft(a ? JSON.parse(JSON.stringify(a)) : null);
  }, [visible, initialAppId]);
  // The screens were edited elsewhere (layout editor): keep the draft's other edits.
  useEffect(() => {
    if (draft && saved && JSON.stringify(saved.layout) !== JSON.stringify(draft.layout)) {
      setDraft((d) => ({ ...d, layout: saved.layout, tabsShown: saved.tabsShown }));
    }
  }, [saved?.layout, saved?.tabsShown]);

  // The picture on the app's notifications, drawn now for a test (Bayit's
  // NotifyIconKeeper redraws it when the emoji or color changes).
  const iconMaker = useRef(null);
  const refreshNotifyIcon = async (app) => {
    if (!notificationsAllowed(app) || app.notifyPicture === "photo" || app.notifyPicture === "home") return;
    const b64 = iconMaker.current ? await iconMaker.current.capture() : plainIconBase64(app.color);
    await saveAppNotificationIcon(app.id, b64);
    await writeNotifyIconKey(app.id, notifyIconKey(app));
  };

  const save = (andThen) => {
    if (!draft) return;
    const app = { ...draft, name: draft.name.trim() || t("אפליקציה חדשה"), savedAt: Date.now() };
    onSaveApp(app);
    setDraft(app);
    // Turned off: the reminders it scheduled won't come.
    if (notificationsAllowed(saved) && !notificationsAllowed(app)) cancelAppNotifications(app.id).catch(() => {});
    if (andThen) return andThen(app);
    if (!app.homeIconAdded) {
      Alert.alert(t("נשמר"), t("להוסיף את {0} למסך הבית של הטלפון?", app.name), [
        { text: t("לא עכשיו"), style: "cancel" },
        { text: t("הוספה למסך הבית"), onPress: () => setHomeFor(app) },
      ]);
    } else {
      setMessage(t("נשמר"));
    }
  };

  const leave = (next) => {
    if (!dirty) return next();
    Alert.alert(t("יש שינויים שלא נשמרו"), "", [
      { text: t("ביטול"), style: "cancel" },
      { text: t("בלי לשמור"), style: "destructive", onPress: next },
      { text: t("שמירה"), onPress: () => save(() => next()) },
    ]);
  };

  // react: start from a React screen (code) instead of blocks.
  const newApp = (react = false) => {
    const app = createMiniApp({
      name: t(react ? "אפליקציית React" : "אפליקציה חדשה"),
      emoji: MINI_APP_EMOJIS[(apps.length + 1) % MINI_APP_EMOJIS.length],
      color: MINI_APP_COLORS[apps.length % MINI_APP_COLORS.length],
      react: react ? exampleReact() : null,
    });
    app.layout.pages.home.title = t(app.layout.pages.home.title);
    app.layout.pages.home.tabLabel = t(app.layout.pages.home.tabLabel);
    const first = app.layout.pages.home.root.children[0];
    if (first.props.text) first.props.text = t(first.props.text);
    onSaveApp(app);
    setDraft(app);
  };

  // Loads app files (shared .salaryapp.json), code files (.js .ts .py .lua
  // .jsx .tsx) and whole apps in a .zip.
  const openFiles = async () => {
    setMessage(null);
    let picked;
    try {
      picked = await pickTextFiles();
    } catch (e) {
      setMessage({ error: true, text: String(e?.message || e) });
      return;
    }
    if (!picked.length) return;
    const { apps: added, modules, problems } = importPicked(picked, { intoApp: !!draft });
    let modulesAdded = 0;
    if (modules.length && draft) {
      setDraft(modules.reduce((a, m) => setModule(a, m), draft));
      modulesAdded = modules.length;
    } else if (modules.length) {
      problems.push(t("קובצי קוד נטענים לתוך אפליקציה. פתחו קודם אפליקציה, או צרפו App.jsx."));
    }
    if (added.length) onAddApps(added);
    const parts = [];
    if (added.length) parts.push(added.length === 1 ? t("נטענה האפליקציה {0}", added[0].name) : t("נטענו {0} אפליקציות", added.length));
    if (modulesAdded) parts.push(t("נוספו {0} מודולי קוד (שמרו כדי לשמור אותם)", modulesAdded));
    if (!parts.length && !problems.length) problems.push(t("לא נמצאה אפליקציה בקבצים"));
    setMessage({ error: !!problems.length && !parts.length, text: [...parts, ...problems].join("\n") });
  };

  // An app scanned from QR codes shown on another phone (see QrShowModal).
  const startScan = () => {
    setMessage(null);
    qrCollector.current = createAppQrCollector();
    setScanning(true);
  };
  const onAppScanned = ({ text }) => {
    setScanning(false);
    const { apps: added, problems } = appsFromFiles([{ name: "app.json", text }], { isKnownType: isKnownBlockType });
    if (added.length) {
      onAddApps(added);
      setMessage(t("נטענה האפליקציה {0}", added[0].name));
    } else setMessage({ error: true, text: problems.map((p) => t(p.message)).join("\n") || t("לא נמצאה אפליקציה בקבצים") });
  };

  // A ready example app (React code), added as a new app of the user's.
  const addExample = (ex) => {
    const { apps: made } = appsFromFiles(ex.files, { name: ex.name, isKnownType: isKnownBlockType });
    if (!made.length) return;
    const app = { ...made[0], emoji: ex.emoji, color: ex.color };
    onAddApps([app]);
    setShowExamples(false);
    setMessage(t("נטענה האפליקציה {0}", app.name));
  };

  const store = draft ? stores[draft.id] || {} : {};

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => leave(onClose)}>
      <View style={[styles.sheet, { paddingBottom: insets.bottom }]}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => leave(onClose)} hitSlop={10}>
            <Text style={styles.done}>{t("סגירה")}</Text>
          </TouchableOpacity>
          <Text style={styles.title}>{t("האפליקציות שלי")}</Text>
          <View style={{ width: 50 }} />
        </View>
        {message ? (
          <Text style={[styles.message, message.error && { color: T.red }]}>{typeof message === "string" ? message : message.text}</Text>
        ) : null}
        {showPlugins && !draft ? (
          <PluginsScreen onBack={() => setShowPlugins(false)} />
        ) : showExamples && !draft ? (
          <ScrollView contentContainerStyle={styles.body}>
            <TouchableOpacity onPress={() => setShowExamples(false)} hitSlop={8}>
              <Text style={styles.done}>{t("חזרה")}</Text>
            </TouchableOpacity>
            <Text style={styles.hint}>
              {t("אפליקציות לדוגמה, כתובות ב-React. מוסיפים, פותחים, ואפשר לשנות להן את הקוד.")}
            </Text>
            <View style={styles.card}>
              {EXAMPLE_APPS.map((ex, i) => (
                <TouchableOpacity
                  key={ex.id}
                  style={[styles.row, i < EXAMPLE_APPS.length - 1 && styles.rowBorder]}
                  onPress={() => addExample(ex)}
                >
                  <AppTile app={ex} size={40} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowLabel} numberOfLines={1}>{ex.name}</Text>
                    <Text style={styles.sub}>{ex.about}</Text>
                  </View>
                  <Ionicons name="add-circle" size={26} color={T.accent} />
                </TouchableOpacity>
              ))}
            </View>
          </ScrollView>
        ) : draft ? (
          <AppDetail
            draft={draft}
            setDraft={setDraft}
            dirty={dirty}
            store={store}
            onBack={() => leave(() => setDraft(null))}
            onSave={() => save()}
            onOpen={() => leave(() => onOpenApp(draft.id))}
            onEditScreens={() => leave(() => onEditScreens(draft.id))}
            onHomeScreen={() => leave(() => setHomeFor(saved || draft))}
            onClearStore={() => onClearStore(draft.id)}
            onTestNotification={async () => {
              try {
                const on = { ...draft, name: draft.name.trim() || t("אפליקציה חדשה") };
                await refreshNotifyIcon(on);
                await sendAppNotification(on, { title: t("התראת ניסיון"), body: t("כך ייראו ההתראות של {0}", on.name) }, { test: true });
              } catch (e) {
                Alert.alert(t("שגיאה"), String(e?.message || e));
              }
            }}
            onPackages={(patch) => {
              // Packages are saved at once (their files already are), with the app as it was saved.
              setDraft((d) => ({ ...d, ...patch }));
              onSaveApp({ ...(saved || draft), ...patch });
            }}
            onDelete={() => {
              onDeleteApp(draft.id);
              setDraft(null);
            }}
          />
        ) : (
          <ScrollView contentContainerStyle={styles.body}>
            <Text style={styles.hint}>
              {t("בונים אפליקציות שלמות בתוך בית: מסכים, עיצוב, נתונים וקוד. כל אפליקציה יכולה לקבל אייקון משלה במסך הבית. הכל נשמר בטלפון, בלי אינטרנט.")}
            </Text>
            <View style={styles.card}>
              {apps.map((a) => (
                <View key={a.id} style={[styles.row, styles.rowBorder]}>
                  <AppTile app={a} size={40} />
                  <TouchableOpacity
                    style={{ flex: 1 }}
                    onPress={() => setDraft(JSON.parse(JSON.stringify(a)))}
                    onLongPress={() => confirmDeleteApp(a, () => onDeleteApp(a.id))}
                  >
                    <Text style={styles.rowLabel} numberOfLines={1}>{a.name}</Text>
                    <Text style={styles.sub}>
                      {t("{0} מסכים · {1} מודולים", a.layout?.tabs?.length || 0, (a.modules || []).length)}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => confirmDeleteApp(a, () => onDeleteApp(a.id))} hitSlop={8} accessibilityLabel={t("מחיקת האפליקציה")} style={{ marginHorizontal: 6 }}>
                    <Ionicons name="trash-outline" size={20} color={T.textMuted || "#8E8E93"} />
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => onOpenApp(a.id)} hitSlop={8} accessibilityLabel={t("פתיחה")}>
                    <Ionicons name="play-circle" size={30} color={a.color || T.accent} />
                  </TouchableOpacity>
                </View>
              ))}
              <Row icon="add-circle" label={t("אפליקציה חדשה")} onPress={() => newApp(false)} />
              <Row icon="logo-react" label={t("אפליקציה חדשה בקוד React")} onPress={() => newApp(true)} />
              <Row icon="sparkles-outline" label={t("דוגמאות מוכנות")} onPress={() => setShowExamples(true)} />
              <Row icon="folder-open-outline" label={t("טעינת קבצים")} onPress={openFiles} />
              {Platform.OS !== "web" ? <Row icon="qr-code-outline" label={t("סריקת קוד QR")} onPress={startScan} /> : null}
              <Row icon="hardware-chip-outline" label={t("תוספים (Swift / Kotlin)")} onPress={() => setShowPlugins(true)} last />
            </View>
            <Text style={styles.hint}>
              {t("אפשר לטעון קובץ אפליקציה, קובצי קוד (.js .ts .py .lua .jsx .tsx), או קובץ ‎.zip עם App.jsx. אפשר גם לפתוח קובץ כזה מכל אפליקציה אחרת עם \"פתיחה באמצעות בית\".")}
            </Text>
            {MINI_APPS_DIR && Platform.OS === "ios" ? (
              <Text style={styles.hint}>
                {t("כל אפליקציה נשמרת גם כתיקייה משלה בקבצים ← בטלפון שלי ← בית ← apps. קבצים שמעתיקים לשם נטענים כשהאפליקציה נפתחת.")}
              </Text>
            ) : null}
          </ScrollView>
        )}
      </View>
      <QrScanModal
        visible={scanning}
        accept={(data) => qrCollector.current.add(data)}
        onScanned={onAppScanned}
        onClose={() => setScanning(false)}
        hint={t("מכוונים את המצלמה לקוד QR של אפליקציה")}
        wrongHint={t("זה לא קוד של אפליקציה")}
      />
      {draft ? <IconMaker ref={iconMaker} app={draft} /> : null}
      {homeFor ? (
        <HomeScreenSheet
          app={homeFor}
          visible={!!homeFor}
          onClose={() => setHomeFor(null)}
          onAdded={(iconB64) => {
            const a = apps.find((x) => x.id === homeFor.id);
            // The same picture on its notifications, unless a photo was chosen for them.
            const usePic = iconB64 && a?.notifyPicture !== "photo";
            if (usePic) saveAppNotificationIcon(homeFor.id, iconB64).catch(() => {});
            const patch = { homeIconAdded: true, ...(usePic ? { notifyPicture: "home" } : {}) };
            if (a) onSaveApp({ ...a, ...patch });
            if (draft?.id === homeFor.id) setDraft((d) => ({ ...d, ...patch }));
          }}
        />
      ) : null}
    </Modal>
  );
}

const styles = themedStyles(() =>
  StyleSheet.create({
    sheet: { flex: 1, backgroundColor: T.bg, paddingTop: 12 },
    header: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 8 },
    title: { fontSize: 17, fontWeight: "800", color: T.text },
    done: { fontSize: 16, fontWeight: "700", color: T.accent },
    body: { padding: 16, gap: 10, paddingBottom: 60 },
    groupTitle: { fontSize: 13, fontWeight: "700", color: T.textSecondary, textAlign: "right", marginTop: 8 },
    hint: { fontSize: 12, color: T.textSecondary, textAlign: "right", lineHeight: 17 },
    warn: { fontSize: 13, color: T.orange, textAlign: "right", lineHeight: 18 },
    ok: { fontSize: 13, color: T.green, textAlign: "right" },
    message: { marginHorizontal: 16, marginBottom: 6, fontSize: 13, color: T.green, textAlign: "right" },
    card: { backgroundColor: T.cardBg, borderRadius: T.radiusMd, borderWidth: 1, borderColor: T.border, overflow: "hidden" },
    cardTitle: { fontSize: 15, fontWeight: "700", color: T.text, textAlign: "right" },
    step: { fontSize: 13, color: T.text, textAlign: "right", lineHeight: 19 },
    mono: { fontFamily: Platform.OS === "android" ? "monospace" : "Menlo", fontSize: 12, textAlign: "left" },
    row: { flexDirection: "row-reverse", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 11, minHeight: 48 },
    rowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: T.border },
    rowLabel: { flex: 1, fontSize: 15, color: T.text, textAlign: "right" },
    sub: { fontSize: 12, color: T.textSecondary, textAlign: "right" },
    fieldLabel: { fontSize: 13, fontWeight: "700", color: T.textSecondary, textAlign: "right" },
    input: { backgroundColor: T.inputBg, borderRadius: 10, padding: 10, color: T.text, fontSize: 15, textAlign: "right" },
    ltrInput: { textAlign: "left", writingDirection: "ltr" },
    chips: { gap: 8, flexDirection: "row-reverse", paddingVertical: 2 },
    chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: T.inputBg, borderWidth: 1, borderColor: T.border },
    chipOn: { backgroundColor: T.accent, borderColor: T.accent },
    chipText: { color: T.text, fontSize: 14 },
    chipTextOn: { color: "#fff", fontWeight: "700" },
    dot: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, borderColor: T.border },
    dotNone: { alignItems: "center", justifyContent: "center", backgroundColor: T.inputBg },
    dotOn: { borderWidth: 3, borderColor: T.text },
    preview: { padding: 12 },
    saveBtn: { backgroundColor: T.accent, paddingHorizontal: 18, paddingVertical: 8, borderRadius: 18 },
    saveText: { color: "#fff", fontWeight: "800", fontSize: 15 },
    link: { color: T.accent, fontWeight: "700", fontSize: 15 },
    smallBtn: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 10, borderRadius: 12, backgroundColor: T.accent },
    smallBtnAlt: { backgroundColor: T.accentLight },
    smallBtnText: { color: "#fff", fontWeight: "700", fontSize: 15 },
    bigBtn: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 14, borderRadius: 14, backgroundColor: T.accent },
    bigBtnText: { color: "#fff", fontWeight: "800", fontSize: 16 },
    status: { flexDirection: "row-reverse", alignItems: "center", gap: 6, padding: 10, borderRadius: 10 },
    statusOk: { backgroundColor: T.greenLight },
    statusBad: { backgroundColor: T.redLight },
    statusText: { flex: 1, fontSize: 13, textAlign: "right" },
  }),
);
