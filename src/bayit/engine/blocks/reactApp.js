/**
 * The "react" block: a mini app screen written in React (JSX or TSX) with
 * React Native components. The code runs in the sandbox (no network, can't
 * reach the app); the app draws what it renders with real native
 * components. With height 0 it fills the page, like a whole app.
 *
 * import { useData, useStore, api } from "salaryapp" gives the live salary
 * values, values kept in the mini app's store, and the app's actions.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { View, Platform, Dimensions, Alert, TouchableOpacity, StyleSheet } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { loadAppPackages } from "../appPackages.js";
import { describeNative } from "../native/nativeBridge.js";

// What the native packages of this build have (read once).
let nativeDesc = null;
const nativeOfBuild = () => (nativeDesc = nativeDesc || describeNative());
import Text from "../../../shared/i18n/Text";
import { registerBlock } from "../registry.js";
import { darkTheme as T, flip, getThemeName } from "../../../shared/theme.js";
import { newBlockId } from "./basic.js";
import { scriptDataOf, SCRIPT_BACKUP_KEY } from "./script.js";
import { scriptActionsToRun, reviewScriptActions } from "../scripts/runtime.js";
import { useScriptHost } from "../scripts/ScriptHost.js";
import { explainError } from "../explainError.js";
import { handleAppRequest } from "../appRequests.js";
import { askNotificationsText } from "../appNotifications.js";
import ReactTree from "../react/ReactTree.js";
import { loadAppDb, saveAppDb, usesAppDb } from "../appDb.js";
import { t, isRTL } from "../../../shared/i18n";
import { applyTree } from "../react/treePatch.js";
import { activeAppId } from "../activeApp.js";

export const EXAMPLE_REACT = `import { useState } from "react";
import { View, Text, Pressable, TextInput, StyleSheet } from "react-native";
import { useData, useStore, api } from "salaryapp";

export default function App() {
  const data = useData();
  const [goal, setGoal] = useStore("goal", 10000);
  const [draft, setDraft] = useState(String(goal));
  const left = Math.max(goal - Math.round(data.month.net), 0);

  return (
    <View style={styles.page}>
      <Text style={styles.title}>{TITLE}</Text>
      <Text style={styles.big}>₪{Math.round(data.month.net).toLocaleString()}</Text>
      <Text style={styles.sub}>{LEFT}: ₪{left.toLocaleString()}</Text>
      <TextInput style={styles.input} value={draft} onChangeText={setDraft} keyboardType="numeric" />
      <Pressable style={styles.button} onPress={() => { setGoal(Number(draft) || 0); api.haptic("success"); }}>
        <Text style={styles.buttonText}>{SAVE}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: 20, gap: 12 },
  title: { fontSize: 18, fontWeight: "700" },
  big: { fontSize: 40, fontWeight: "800", color: "#34C759" },
  sub: { fontSize: 15, color: "#8E8E93" },
  input: { borderWidth: 1, borderColor: "#C7C7CC", borderRadius: 12, padding: 12, fontSize: 17 },
  button: { backgroundColor: "#007AFF", borderRadius: 12, padding: 14, alignItems: "center" },
  buttonText: { color: "#fff", fontSize: 17, fontWeight: "700" },
});
`;

export const exampleReact = () =>
  EXAMPLE_REACT.replace("TITLE", JSON.stringify(t("נטו החודש")))
    .replace("LEFT", JSON.stringify(t("נשאר ליעד")))
    .replace("SAVE", JSON.stringify(t("שמירת יעד")))
    .replace(/<Text style=\{styles\.(\w+)\}>\{"([^"]*)"\}/g, "<Text style={styles.$1}>$2");

const dataKeyOf = (engine) => {
  const d = engine?.data;
  return d ? [d.month.key, d.month.shiftCount, d.month.hours, d.month.net, d.today.hours, d.shift.running, d.job.id].join("|") : "";
};

// The React apps on screen, for the phone's "back" (edge swipe, Android's button).
const backHandlers = new Set();
let backSeq = 0;
/** One screen back inside the open app. Resolves false when the app has nowhere to go back to. */
export async function appBack() {
  for (const ask of [...backHandlers].reverse()) if (await ask()) return true;
  return false;
}

/**
 * One React screen in the sandbox. Apps people build pass only code; the
 * salary app's own screens (src/apps/salary/sandbox) also pass `data`, what
 * the screen draws from (useData() gives it), and `builtIn`, so changes
 * they ask for are confirmed the way the salary app always asked.
 */
export function ReactAppBlock({ code, height, engine, data: screenData = null, builtIn = false, onAction = null, gestureRefs = null }) {
  const host = useScriptHost();
  const mini = engine?.miniApp || null;
  const [tree, setTree] = useState(null);
  const [error, setError] = useState(null);
  const [restarts, setRestarts] = useState(0);
  const backWaiting = useRef(new Map());
  const session = useRef(null);
  const engineRef = useRef(engine);
  engineRef.current = engine;
  // The latest values, for a page that starts a moment after this render.
  const screenDataRef = useRef(screenData);
  screenDataRef.current = screenData;
  // The store as the sandbox last sent it, so it isn't sent straight back.
  const sentStore = useRef(null);
  const modulesKey = JSON.stringify(mini?.modules || []);

  const runActions = async (actions) => {
    const eng = engineRef.current;
    const specs = scriptActionsToRun(actions);
    if (!specs.length || !eng) return;
    if (builtIn) return runBuiltInActions(specs, eng);
    const review = reviewScriptActions(specs, eng.app?.shifts || {});
    const go = async () => {
      if (review.changesData && eng.app?.snapshotData) {
        AsyncStorage.setItem(SCRIPT_BACKUP_KEY, JSON.stringify(eng.app.snapshotData())).catch(() => {});
      }
      for (const spec of specs) {
        try {
          await eng.runAction(spec);
        } catch {
          setError({ error: t("הפעולה {0} נכשלה", spec.action) });
          break;
        }
      }
    };
    if (review.needsConfirm) {
      Alert.alert(t("האפליקציה רוצה:"), review.lines.map((l) => `• ${t(...l)}`).join("\n"), [
        { text: t("ביטול"), style: "cancel" },
        { text: t("אישור"), onPress: go },
      ]);
    } else go();
  };

  // The salary app's own screens: a delete asks like the old screens did;
  // nothing else asks, since these are the app's own buttons.
  const onActionRef = useRef(onAction);
  onActionRef.current = onAction;
  const runBuiltInActions = (specs, eng) => {
    const run = (list) => list.forEach((spec) => {
      try {
        eng.runAction(spec);
      } catch {
        setError({ error: t("הפעולה {0} נכשלה", spec.action) });
      }
    });
    // The screen's own actions (a day tapped, the month changed) first.
    const own = onActionRef.current;
    const left = own ? specs.filter((s) => !own(s)) : specs;
    const deletes = left.filter((s) => s.action === "deleteShift");
    const rest = left.filter((s) => s.action !== "deleteShift");
    run(rest);
    if (!deletes.length) return;
    Alert.alert(t("מחיקה"), t("האם למחוק משמרת זו?"), [
      { text: t("ביטול"), style: "cancel" },
      { text: t("מחק"), style: "destructive", onPress: () => run(deletes) },
    ]);
  };

  // Asks once whether this app may use the internet (or call the phone's
  // own classes directly), and remembers.
  const asking = useRef({});
  const askOnce = (key, title, body) => {
    const m = engineRef.current?.miniApp;
    const now = m?.permissions?.[key];
    if (!m || now === false) return Promise.resolve(false);
    const a = asking.current[key];
    if (now === true || a?.ok) return Promise.resolve(true);
    if (a) return a.promise;
    const promise = new Promise((resolve) => {
      const done = (ok) => {
        m.setPermission(key, ok);
        asking.current[key] = ok ? { ok: true } : null;
        resolve(ok);
      };
      if (Platform.OS === "web") done(globalThis.confirm?.(`${title}\n\n${body}`) === true);
      else
        Alert.alert(title, body, [
          { text: t("לא לאפשר"), style: "cancel", onPress: () => done(false) },
          { text: t("לאפשר"), onPress: () => done(true) },
        ]);
    });
    asking.current[key] = { promise };
    return promise;
  };
  const allowInternet = () => {
    const name = engineRef.current?.miniApp?.name;
    return askOnce(
      "internet",
      t("גישה לאינטרנט"),
      t("לאפשר ל-{0} להשתמש באינטרנט? בית עצמו נשאר בלי אינטרנט. אפשר לבטל בכל רגע ב\"האפליקציות שלי\".", name),
    );
  };
  const allowNative = () => {
    const name = engineRef.current?.miniApp?.name;
    return askOnce(
      "native",
      t("גישה ישירה לטלפון"),
      t("לאפשר ל-{0} לקרוא ישירות לקוד של הטלפון (פנס, מסך, חיישנים ועוד)? תנו את זה רק לאפליקציות שאתם סומכים עליהן. אפשר לבטל בכל רגע ב\"האפליקציות שלי\".", name),
    );
  };
  // Notifications with the app's own name and picture: on only when the
  // user allowed them for this app (asked the first time).
  const notifyApp = async () => {
    const m = engineRef.current?.miniApp;
    if (!m) return null;
    const { title, body } = askNotificationsText(m.name);
    if (!(await askOnce("notifications", title, body))) throw new Error(t("ההתראות של {0} כבויות", m.name));
    return { id: m.id, name: m.name, color: m.color, emoji: m.emoji, permissions: { ...(m.permissions || {}), notifications: true } };
  };
  const notificationsOn = () => engineRef.current?.miniApp?.permissions?.notifications === true || asking.current.notifications?.ok === true;
  // Tap timing (api.perf()): from a tap sent to the sandbox until the
  // screen it answered with is on the phone. The salary app's speed test.
  // `parts` splits each tap: the app's own code, the way there and back,
  // and drawing the answer.
  const perf = useRef({ taps: [], parts: [], pending: null, nodes: 0 });
  const known = useRef(new Map());
  const answer = async (msg) => {
    let reply;
    if (msg.kind === "perf") {
      const taps = perf.current.taps;
      const sorted = [...taps].sort((a, b) => a - b);
      const at = (q) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] : null);
      const mid = (key) => {
        const list = perf.current.parts.map((x) => x[key]).sort((a, b) => a - b);
        return list.length ? list[Math.floor(list.length / 2)] : null;
      };
      const parts = { code: mid("code"), way: mid("way"), draw: mid("draw") };
      if (msg.args?.reset) {
        perf.current.taps = [];
        perf.current.parts = [];
      }
      session.current?.send({
        type: "response",
        rid: msg.rid,
        ok: true,
        value: { count: taps.length, last: taps[taps.length - 1] ?? null, median: at(0.5), p90: at(0.9), nodes: perf.current.nodes, parts },
      });
      return;
    }
    try {
      const onNativeEvent = (ev) => session.current?.send({ type: "nativeEvent", ...ev });
      const value = await handleAppRequest(msg.kind, msg.args, {
        appId: engineRef.current?.miniApp?.id,
        allowInternet,
        allowNative,
        notifyApp,
        notificationsOn,
        onNativeEvent,
        apps: () => engineRef.current?.app?.miniApps || [],
        openApp: (id) => engineRef.current?.runAction({ action: "openMiniApp", args: { id } }),
        salary: engineRef.current?.app?.salary,
        widget: engineRef.current?.miniApp?.widget || null,
        // The app itself (badge, actions, share kinds) and saving those (appSystem.js).
        thisApp: () => engineRef.current?.miniApp || null,
        updateApp: (patch) => engineRef.current?.miniApp?.update?.(patch),
      });
      reply = { type: "response", rid: msg.rid, ok: true, value: value === undefined ? null : value };
    } catch (e) {
      reply = { type: "response", rid: msg.rid, ok: false, error: String(e?.message || e) };
    }
    session.current?.send(reply);
  };

  useEffect(() => {
    if (!host?.session) return undefined;
    setError(null);
    setTree(null);
    const store = mini?.getStore?.() || {};
    sentStore.current = JSON.stringify(store);
    const appId = mini?.id || null;
    const wantsDb = !!appId && usesAppDb(code, mini?.modules);
    let s = null;
    let gone = false;
    const begin = (db, packages) => {
      if (gone) return;
      s = host.session(
        {
          code: String(code || ""),
          modules: mini?.modules || [],
          // Read now, not when the effect ran: values that changed while
          // the app's files were read (the shifts, at launch) must be in it.
          data: screenDataRef.current || (engineRef.current ? scriptDataOf(engineRef.current) : {}),
          appStore: store,
          os: Platform.OS,
          window: Dimensions.get("window"),
          scheme: getThemeName?.() === "light" ? "light" : "dark",
          rtl: isRTL(),
          wantsDb,
          db,
          packages: packages || {},
          native: nativeOfBuild(),
        },
        (msg) => {
          if (msg.type === "tree") {
            // Only what changed arrives; the rest stays the same objects.
            const next = applyTree(known.current, msg.tree, msg.patch === true);
            if (!next) return s?.send({ type: "resync" });
            const p = perf.current.pending;
            if (p && !p.tree) {
              p.tree = true;
              p.got = Date.now();
              p.code = Number(msg.ms) || 0;
            }
            setTree(next);
            setError((e) => (e?.where === "start" || e?.fatal ? e : null));
          } else if (msg.type === "actions") runActions(msg.actions);
          else if (msg.type === "request") answer(msg);
          else if (msg.type === "store") {
            sentStore.current = JSON.stringify(msg.appStore || {});
            engineRef.current?.miniApp?.saveStore?.(msg.appStore || {});
          } else if (msg.type === "alert") Alert.alert("", msg.message);
          else if (msg.type === "navBack") {
            backWaiting.current.get(msg.id)?.(!!msg.handled);
            backWaiting.current.delete(msg.id);
          } else if (msg.type === "error") setError(msg);
          else if (msg.type === "db" && appId) saveAppDb(appId, msg.data).catch((e) => console.error("app database not saved", e));
        },
        // A saved app gets a sandbox of its own (its own web process on the phone).
        { own: !!appId },
      );
      session.current = s;
    };
    // An app with a database opens it first (it is read from its file),
    // and its npm packages are read too.
    Promise.all([
      wantsDb ? loadAppDb(appId).catch(() => null) : null,
      appId ? loadAppPackages(appId).catch(() => ({})) : {},
    ]).then(([db, packages]) => begin(db, packages));
    return () => {
      gone = true;
      s?.stop();
      session.current = null;
      // Native objects the app still holds (see engine/native/runtime.js).
      if (appId) require("../native/runtime.js").releaseApp(appId);
    };
  }, [host, code, modulesKey, mini?.packagesAt, restarts]);

  // The phone's "back": the app goes one screen back if it can (see appBack).
  const miniIdRef = useRef(null);
  miniIdRef.current = mini?.id || null;
  useEffect(() => {
    const ask = () =>
      new Promise((resolve) => {
        if (!session.current) return resolve(false);
        // Only the app on screen goes back (others stay open, hidden).
        if ((miniIdRef.current || null) !== activeAppId()) return resolve(false);
        const id = ++backSeq;
        backWaiting.current.set(id, resolve);
        session.current.send({ type: "navBack", id });
        setTimeout(() => {
          if (backWaiting.current.delete(id)) resolve(false);
        }, 400);
      });
    backHandlers.add(ask);
    return () => backHandlers.delete(ask);
  }, []);

  // New salary values, or a store changed elsewhere: the app redraws.
  const screenJson = screenData ? JSON.stringify(screenData) : null;
  const dataKey = screenJson ?? dataKeyOf(engine);
  const storeJson = JSON.stringify(mini?.getStore?.() || {});
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (!session.current || (!engine && !screenData)) return;
    const storeChanged = storeJson !== sentStore.current;
    sentStore.current = storeJson;
    session.current.send({
      type: "data",
      data: screenData || scriptDataOf(engine),
      appStore: storeChanged ? JSON.parse(storeJson) : undefined,
    });
  }, [dataKey, storeJson]);

  const send = useMemo(
    () => (msg) => {
      if (msg?.type === "event" && /:on(Press|PressIn|ValueChange|ChangeText)$/.test(String(msg.h))) {
        perf.current.pending = { at: Date.now(), tree: false };
      }
      session.current?.send(msg);
    },
    [],
  );
  // The screen a tap asked for is drawn: note how long it took.
  useEffect(() => {
    const p = perf.current.pending;
    if (!tree || !p?.tree) return;
    perf.current.pending = null;
    const now = Date.now();
    perf.current.taps = [...perf.current.taps.slice(-199), now - p.at];
    perf.current.parts = [...perf.current.parts.slice(-199), { code: p.code, way: Math.max(0, p.got - p.at - p.code), draw: now - p.got }];
    let n = 0;
    const count = (list) => (list || []).forEach((c) => { n++; if (c && typeof c === "object") count(c.children); });
    count(tree);
    perf.current.nodes = n;
  }, [tree]);
  const fill = !(Number(height) > 0);
  const errorText = error
    ? (() => {
        const head = error.line
          ? error.module
            ? t("שגיאה במודול {0}{1}: {2}", error.module, ` (${t("שורה {0}", error.line)})`, "")
            : t("שגיאה בשורה {0}", error.line)
          : t("שגיאה באפליקציה");
        const plain = explainError(error.error);
        return `${head} ${plain ? `${t(...plain)}\n(${error.error})` : error.error}`;
      })()
    : null;

  return (
    <View style={fill ? { flex: 1, minHeight: 300 } : { height: Number(height) }}>
      {tree ? <ReactTree tree={tree} send={send} allowNet={mini?.permissions?.internet === true} rtl={isRTL()} gestureRefs={gestureRefs} /> : null}
      {error?.fatal ? (
        // The app stopped: a screen of its own with a way to start again, not a line of red text.
        <View style={[StyleSheet.absoluteFill, { backgroundColor: T.bg, alignItems: "center", justifyContent: "center", padding: 28, gap: 14 }]}>
          <Text style={{ color: T.text, fontSize: 20, fontWeight: "800", textAlign: "center" }}>{t("האפליקציה נעצרה")}</Text>
          <Text style={{ color: T.textSecondary, fontSize: 14, lineHeight: 20, textAlign: "center" }} selectable>
            {errorText}
          </Text>
          <TouchableOpacity
            onPress={() => {
              setError(null);
              setRestarts((n) => n + 1);
            }}
            style={{ backgroundColor: T.accent, borderRadius: T.radiusMd, paddingVertical: 12, paddingHorizontal: 26 }}
          >
            <Text style={{ color: "#fff", fontSize: 16, fontWeight: "700" }}>{t("הפעלה מחדש")}</Text>
          </TouchableOpacity>
        </View>
      ) : errorText ? (
        <TouchableOpacity
          onPress={() => setError(null)}
          style={{ margin: 8, padding: 12, borderRadius: T.radiusMd, borderWidth: 1, borderColor: T.red, backgroundColor: T.cardBg }}
        >
          <Text style={flip({ color: T.red, fontSize: 13, textAlign: "right" })} selectable>
            {errorText}
          </Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

registerBlock("react", {
  component: ReactAppBlock,
  group: "custom",
  label: "React",
  describe: () => t("מסך React"),
  fields: [
    { key: "code", label: "קוד React (JSX)", type: "code" },
    { key: "height", label: "גובה (0 = כל המסך)", type: "number" },
  ],
  create: () => ({ id: newBlockId(), type: "react", props: { code: exampleReact(), height: 0, lang: "jsx" } }),
});
