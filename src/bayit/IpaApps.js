/**
 * "אפליקציות iPhone" (from the gear on בית's home screen, or "Open in בית"
 * on an .ipa): the .ipa apps inside בית. See engine/ipaApps.js for how they
 * run. Each app shows what it needs next:
 *   web apps run now; native apps need their code installed once through
 *   SwiftIPA ("prepare install" builds the package and opens the share
 *   sheet), then a tap restarts בית into them.
 */
import React, { useCallback, useEffect, useState } from "react";
import { Modal, View, ScrollView, TouchableOpacity, Alert, StyleSheet, Image, ActivityIndicator, Switch, TextInput } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";
import * as DocumentPicker from "expo-document-picker";
import * as Sharing from "expo-sharing";
import Text from "../shared/i18n/Text";
import Ionicons from "../shared/i18n/Ionicons";
import { darkTheme as T, themedStyles } from "../shared/theme.js";
import { t, appName } from "../shared/i18n";
import IpaFiles from "./engine/IpaFiles.js";
import {
  ipaSupported, loadIpaApps, importIpa, refreshIpaApp, removeIpaApp, installedCode, appStatus, nativeApps,
  buildPackage, launchApp, absUri, signingStatus, importCertificate, forgetCertificate, testSigning,
} from "./engine/ipaApps.js";

const STATUS = {
  web: { icon: "globe-outline", text: "אפליקציית ווב: רצה עכשיו", color: "#22a06b" },
  ready: { icon: "checkmark-circle-outline", text: "מותקנת: מוכנה להפעלה", color: "#22a06b" },
  changed: { icon: "refresh-circle-outline", text: "הקוד השתנה: צריך להתקין שוב", color: "#d98a00" },
  install: { icon: "download-outline", text: "צריך התקנה דרך SwiftIPA", color: "#d98a00" },
  encrypted: { icon: "lock-closed-outline", text: "מוצפנת (מה-App Store): צריך .ipa לא מוצפן", color: "#d64545" },
  "not-arm64": { icon: "close-circle-outline", text: "אין בה קוד לאייפון", color: "#d64545" },
};

const KIND = { native: "Swift / Objective-C", "react-native": "React Native", flutter: "Flutter", web: "Web" };

const ERRORS = {
  "not-a-zip": "זה לא קובץ .ipa תקין",
  "no-app-inside": "לא נמצאה אפליקציה בתוך הקובץ",
  "too-big": "החבילה גדולה מ-4GB",
  "not-installed": "הקוד של האפליקציה עוד לא מותקן",
};
const errText = (e) => t(ERRORS[String(e?.message || e)] || "משהו השתבש: {0}", String(e?.message || e));

function AppIcon({ app }) {
  if (app.icon) return <Image source={{ uri: absUri(app.icon) }} style={styles.icon} />;
  return (
    <View style={[styles.icon, { backgroundColor: T.accent, alignItems: "center", justifyContent: "center" }]}>
      <Ionicons name="logo-apple" size={20} color="#fff" />
    </View>
  );
}

function WebRunner({ app, onClose }) {
  const insets = useSafeAreaInsets();
  if (!app) return null;
  const folder = absUri(app.appPath);
  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: "#000", paddingBottom: insets.bottom }}>
        <View style={styles.grabber} />
        <WebView
          source={{ uri: `${folder}/${app.webEntry}` }}
          originWhitelist={["*"]}
          allowFileAccess
          allowFileAccessFromFileURLs
          allowUniversalAccessFromFileURLs
          allowingReadAccessToURL={folder}
          style={{ flex: 1 }}
        />
      </View>
    </Modal>
  );
}

function Signing({ onDone }) {
  const [status, setStatus] = useState(null);
  const [password, setPassword] = useState("");
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const refresh = () => signingStatus().then(setStatus).catch(() => setStatus(null));
  useEffect(() => {
    refresh();
  }, []);
  const pick = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: "*/*", copyToCacheDirectory: true });
    if (res.canceled) return;
    const asset = (res.assets || [res])[0];
    const r = await importCertificate(asset.uri, password);
    if (!r?.ok) Alert.alert(t("התעודה לא נטענה"), r?.error === "wrong-password" ? t("סיסמה שגויה") : String(r?.error || ""));
    refresh();
  };
  const test = async () => {
    setBusy(true);
    try {
      setResult(await testSigning());
    } finally {
      setBusy(false);
    }
  };
  const p = status?.profile || {};
  const c = status?.certificate;
  const line = (label, value, good) => (
    <View style={styles.kv}>
      <Text style={styles.sub}>{label}</Text>
      <Text style={[styles.rowLabel, good === false && { color: "#d64545" }, good === true && { color: "#22a06b" }]}>{value}</Text>
    </View>
  );
  return (
    <View style={styles.card}>
      <View style={{ padding: 14, gap: 6 }}>
        <Text style={styles.hint2}>
          {t("לא חובה. עם התעודה (.p12) ש-SwiftIPA משתמש בה, {0} חותם לבד ואין צורך בהתקנה חוזרת. עובד רק עם תעודת פיתוח (Development).", appName())}
        </Text>
        {status ? (
          <>
            {line(t("פרופיל"), `${p.name || "?"} · ${p.type || "?"}`, p.type ? p.type === "development" : undefined)}
            {line("get-task-allow", status.getTaskAllow ? t("כן") : t("לא"), status.getTaskAllow)}
            {line(t("צוות"), status.team || "?")}
            {line(t("תעודה"), c ? (c.broken ? t("לא נקראת") : `${c.name || ""}`) : t("לא נטענה"), c ? !c.broken && c.inProfile !== false : undefined)}
            {status.lastTestCrashed ? <Text style={[styles.sub, { color: "#d64545" }]}>{t("הבדיקה הקודמת סגרה את {0}", appName())}</Text> : null}
          </>
        ) : null}
        <TextInput
          style={styles.input}
          placeholder={t("סיסמת התעודה")}
          placeholderTextColor={T.textSecondary}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoCapitalize="none"
        />
        <View style={styles.btnRow}>
          <TouchableOpacity style={styles.smallBtn} onPress={pick}>
            <Text style={styles.smallBtnText}>{t("טעינת .p12")}</Text>
          </TouchableOpacity>
          {c ? (
            <TouchableOpacity style={styles.smallBtn} onPress={test} disabled={busy}>
              <Text style={styles.smallBtnText}>{busy ? "…" : t("בדיקת חתימה")}</Text>
            </TouchableOpacity>
          ) : null}
          {c ? (
            <TouchableOpacity style={styles.smallBtn} onPress={() => forgetCertificate().then(refresh)}>
              <Text style={[styles.smallBtnText, { color: "#d64545" }]}>{t("הסרה")}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        {result ? (
          <Text selectable style={[styles.sub, { color: result.ok ? "#22a06b" : "#d64545" }]}>
            {result.ok ? t("החתימה עובדת בטלפון הזה") : t("החתימה לא עבדה")}
            {"\n"}
            {JSON.stringify(result)}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

export default function IpaApps({ visible, onClose, importUri, onImported }) {
  const insets = useSafeAreaInsets();
  const [apps, setApps] = useState([]);
  const [installed, setInstalled] = useState({});
  const [busy, setBusy] = useState(null); // text while working
  const [files, setFiles] = useState(null);
  const [web, setWeb] = useState(null);
  const [withExt, setWithExt] = useState(true);
  const [advanced, setAdvanced] = useState(false);

  const reload = useCallback(async () => {
    setApps(await loadIpaApps());
    setInstalled(await installedCode());
  }, []);

  useEffect(() => {
    if (visible) reload();
  }, [visible, reload]);

  const add = async (uri) => {
    setBusy(t("פותח את הקובץ…"));
    try {
      const app = await importIpa(uri);
      await reload();
      const st = appStatus(app, installed);
      Alert.alert(
        t("נוספה {0}", app.name),
        st === "web"
          ? t("זו אפליקציית ווב: אפשר להפעיל אותה עכשיו.")
          : st === "encrypted"
            ? t("הקובץ מוצפן (הורד מה-App Store), ולכן הקוד שלו לא ירוץ. אפשר עדיין לראות ולערוך את הקבצים.")
            : t("כדי להריץ אותה: \"הכנת התקנה\", ובחלון השיתוף בוחרים SwiftIPA."),
      );
    } catch (e) {
      Alert.alert(t("הקובץ לא נפתח"), errText(e));
    } finally {
      setBusy(null);
    }
  };

  // Opened with an .ipa from Files / Safari ("Open in בית").
  useEffect(() => {
    if (visible && importUri) {
      add(importUri);
      onImported?.();
    }
  }, [visible, importUri]);

  const pick = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: "*/*", copyToCacheDirectory: true });
    if (res.canceled) return;
    const asset = (res.assets || [res])[0];
    if (!/\.ipa$/i.test(asset.name || asset.uri)) return Alert.alert("", t("בוחרים קובץ .ipa"));
    add(asset.uri);
  };

  const prepare = async () => {
    setBusy(t("בונה את חבילת ההתקנה…"));
    try {
      const pkg = await buildPackage(apps, { extensions: withExt });
      setBusy(null);
      const notes = pkg.problems.map((p) => (p.error === "same-name" ? t("{0}: ל{1} כבר יש {2}, נשאר של {1}", apps.find((a) => a.id === p.id)?.name || p.id, appName(), p.file) : `${apps.find((a) => a.id === p.id)?.name || p.id}: ${p.error}`));
      if (notes.length) Alert.alert(t("שימו לב"), notes.join("\n"));
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(pkg.uri, { UTI: "com.apple.itunes.ipa", mimeType: "application/octet-stream", dialogTitle: t("פותחים ב-SwiftIPA") });
      }
    } catch (e) {
      Alert.alert(t("החבילה לא נבנתה"), errText(e));
    } finally {
      setBusy(null);
    }
  };

  const run = async (app) => {
    const st = appStatus(app, installed);
    if (st === "web") return setWeb(app);
    if (st === "ready" || st === "changed") {
      if (st === "changed") {
        return Alert.alert(t("הקוד השתנה"), t("תרוץ הגרסה שהותקנה. כדי להריץ את השינוי מתקינים שוב דרך SwiftIPA."), [
          { text: t("ביטול"), style: "cancel" },
          { text: t("הפעלה"), onPress: () => go(app) },
        ]);
      }
      return go(app);
    }
    if (st === "install") return Alert.alert(t("עוד לא מותקנת"), t("\"הכנת התקנה\" ובוחרים SwiftIPA. אחרי ההתקנה האפליקציה תרוץ בלחיצה."));
    Alert.alert("", t(STATUS[st]?.text || ""));
  };

  const go = (app) =>
    Alert.alert(t("פותח את {0}", app.name), t("{0} ייפתח מחדש ישר לתוך האפליקציה. כדי לחזור: מחזיקים שלוש אצבעות על המסך שנייה אחת.", appName()), [
      { text: t("ביטול"), style: "cancel" },
      { text: t("פתיחה"), onPress: () => launchApp(app).catch((e) => Alert.alert("", errText(e))) },
    ]);

  const menu = (app) =>
    Alert.alert(app.name, `${app.bundleId}\n${app.version ? `v${app.version} · ` : ""}${KIND[app.kind] || app.kind}`, [
      { text: t("קבצים"), onPress: () => setFiles(app) },
      {
        text: t("מחיקה"),
        style: "destructive",
        onPress: () => removeIpaApp(app).then(reload),
      },
      { text: t("ביטול"), style: "cancel" },
    ]);

  const needInstall = nativeApps(apps).some((a) => appStatus(a, installed) !== "ready");

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[styles.sheet, { paddingBottom: insets.bottom }]} testID="ipa-apps">
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} hitSlop={10} style={{ width: 60 }}>
            <Text style={styles.done}>{t("סגירה")}</Text>
          </TouchableOpacity>
          <Text style={styles.title}>{t("אפליקציות iPhone")}</Text>
          <TouchableOpacity onPress={pick} hitSlop={10} style={{ width: 60, alignItems: "flex-start" }} disabled={!ipaSupported()}>
            <Ionicons name="add" size={24} color={T.accent} />
          </TouchableOpacity>
        </View>

        {!ipaSupported() ? (
          <View style={styles.center}>
            <Text style={styles.hint2}>{t("צריך גרסה חדשה של {0} כדי להריץ קובצי .ipa (רק באייפון).", appName())}</Text>
          </View>
        ) : (
          <ScrollView contentContainerStyle={styles.body}>
            {busy ? (
              <View style={[styles.row, { justifyContent: "center" }]}>
                <ActivityIndicator color={T.accent} />
                <Text style={styles.sub}>{busy}</Text>
              </View>
            ) : null}

            {apps.length ? (
              <View style={styles.card}>
                {apps.map((app, i) => {
                  const st = STATUS[appStatus(app, installed)];
                  return (
                    <TouchableOpacity key={app.id} style={[styles.row, i < apps.length - 1 && styles.rowBorder]} onPress={() => run(app)} onLongPress={() => menu(app)}>
                      <AppIcon app={app} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.rowLabel} numberOfLines={1}>{app.name}</Text>
                        <View style={styles.statusRow}>
                          <Ionicons name={st.icon} size={13} color={st.color} />
                          <Text style={[styles.sub, { color: st.color }]}>{t(st.text)}</Text>
                        </View>
                      </View>
                      <TouchableOpacity onPress={() => setFiles(app)} hitSlop={8}>
                        <Ionicons name="folder-open-outline" size={20} color={T.accent} />
                      </TouchableOpacity>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : (
              <TouchableOpacity style={[styles.card, styles.empty]} onPress={pick}>
                <Ionicons name="logo-apple" size={36} color={T.accent} />
                <Text style={styles.rowLabel}>{t("הוספת .ipa")}</Text>
                <Text style={styles.hint2}>{t("מורידים .ipa ובוחרים אותו כאן, או ב\"קבצים\": שיתוף ← פתיחה ב{0}.", appName())}</Text>
              </TouchableOpacity>
            )}
            {apps.length ? <Text style={styles.hint}>{t("לחיצה מפעילה, לחיצה ארוכה לעוד אפשרויות.")}</Text> : null}

            {nativeApps(apps).length ? (
              <>
                <Text style={styles.group}>{t("התקנה")}</Text>
                <View style={styles.card}>
                  <TouchableOpacity style={[styles.row, styles.rowBorder]} onPress={prepare} disabled={!!busy}>
                    <Ionicons name="cube-outline" size={22} color={needInstall ? "#d98a00" : T.accent} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowLabel}>{t("הכנת התקנה ל-SwiftIPA")}</Text>
                      <Text style={styles.sub}>{t("{0} עם הקוד של האפליקציות, נחתם בתעודה שלך. המידע נשמר.", appName())}</Text>
                    </View>
                  </TouchableOpacity>
                  <View style={styles.row}>
                    <Text style={[styles.rowLabel, { flex: 1 }]}>{t("גם התוספים שלהן (ווידג׳טים, שיתוף)")}</Text>
                    <Switch value={withExt} onValueChange={setWithExt} />
                  </View>
                </View>
                <Text style={styles.hint}>
                  {t("פעם אחת לכל אפליקציה חדשה או שינוי בקוד שלה. תמונות, טקסטים והגדרות משתנים בלי התקנה.")}
                </Text>
              </>
            ) : null}

            <TouchableOpacity onPress={() => setAdvanced((v) => !v)} style={{ marginTop: 18 }}>
              <Text style={styles.group}>{advanced ? "▾ " : "▸ "}{t("מתקדם: חתימה בלי התקנה חוזרת")}</Text>
            </TouchableOpacity>
            {advanced ? <Signing /> : null}
          </ScrollView>
        )}

        <IpaFiles
          visible={!!files}
          app={files}
          onClose={() => setFiles(null)}
          onChanged={() => files && refreshIpaApp(files).then(reload)}
        />
        {web ? <WebRunner app={web} onClose={() => setWeb(null)} /> : null}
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
    title: { color: T.text, fontSize: 17, fontWeight: "700" },
    done: { color: T.accent, fontSize: 16, fontWeight: "600" },
    body: { padding: 16, paddingBottom: 40 },
    center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
    group: { color: T.textSecondary, fontSize: 13, fontWeight: "600", marginTop: 18, marginBottom: 8, textAlign: "right" },
    hint: { color: T.textSecondary, fontSize: 12, marginTop: 6, textAlign: "right" },
    hint2: { color: T.textSecondary, fontSize: 13, textAlign: "center" },
    card: { backgroundColor: T.cardBg, borderRadius: 14, overflow: "hidden" },
    empty: { alignItems: "center", gap: 8, padding: 24 },
    row: { flexDirection: "row-reverse", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
    rowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: T.border },
    rowLabel: { color: T.text, fontSize: 15, textAlign: "right" },
    sub: { color: T.textSecondary, fontSize: 12, marginTop: 1, textAlign: "right" },
    statusRow: { flexDirection: "row-reverse", alignItems: "center", gap: 4, marginTop: 2 },
    icon: { width: 40, height: 40, borderRadius: 10 },
    kv: { flexDirection: "row-reverse", justifyContent: "space-between", gap: 8 },
    input: { backgroundColor: T.bg, color: T.text, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, textAlign: "right", marginTop: 6 },
    btnRow: { flexDirection: "row-reverse", gap: 8, flexWrap: "wrap" },
    smallBtn: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10, backgroundColor: T.bg },
    smallBtnText: { color: T.accent, fontSize: 14, fontWeight: "600" },
    grabber: { alignSelf: "center", width: 36, height: 5, borderRadius: 3, backgroundColor: "#666", marginVertical: 6 },
  }),
);
