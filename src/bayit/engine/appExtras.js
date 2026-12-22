/**
 * More things an app in "האפליקציות שלי" can ask for (see appRequests.js):
 * reminders at a time or on repeat, sounds, scanning a code, its own files,
 * other apps, and salary values of any month. All offline.
 *
 * Pure checks are exported for tests; the rest loads its package on first use.
 */
import { Platform } from "react-native";
import { t } from "../../shared/i18n";

const load = (get) => {
  try {
    return get();
  } catch {
    throw new Error(t("צריך גרסה חדשה של בית בשביל זה"));
  }
};
const native = Platform.OS === "ios" || Platform.OS === "android";
const phoneOnly = () => {
  if (!native) throw new Error(t("זה עובד רק בטלפון"));
};

export const MAX_FILE = 5 * 1024 * 1024;
export const MAX_REMINDERS = 60;

/** A reminder's id: the app's own short name for it. */
export const cleanKey = (v) => {
  const key = String(v ?? "").trim();
  if (!/^[\w\-.]{1,40}$/.test(key)) throw new Error(t("שם לא תקין: {0}", key.slice(0, 40)));
  return key;
};

/** A file name inside the app's folder: no folders, no dots first. */
export const cleanFileName = (v) => {
  const name = String(v ?? "").trim();
  if (!name || name.length > 80 || /[\\/:*?"<>|\0]/.test(name) || name.startsWith(".")) {
    throw new Error(t("שם קובץ לא תקין: {0}", name.slice(0, 40)));
  }
  return name;
};

/** When a reminder fires: { type: "date" | "timeInterval" | "daily" | "weekly", ... }. Pure. */
export function reminderTrigger(args = {}, now = Date.now()) {
  const repeat = args.repeat == null ? null : String(args.repeat);
  if (repeat && !["daily", "weekly"].includes(repeat)) throw new Error(t("חזרה לא מוכרת: {0}", repeat));
  if (repeat) {
    const hour = Number(args.hour);
    const minute = Number(args.minute ?? 0);
    if (!Number.isInteger(hour) || hour < 0 || hour > 23 || !Number.isInteger(minute) || minute < 0 || minute > 59) {
      throw new Error(t("שעה לא תקינה"));
    }
    if (repeat === "daily") return { type: "daily", hour, minute };
    const weekday = Number(args.weekday); // 1 = Sunday ... 7 = Saturday
    if (!Number.isInteger(weekday) || weekday < 1 || weekday > 7) throw new Error(t("יום לא תקין"));
    return { type: "weekly", weekday, hour, minute };
  }
  if (args.at != null) {
    const at = new Date(args.at).getTime();
    if (!Number.isFinite(at)) throw new Error(t("תאריך לא תקין"));
    if (at <= now) throw new Error(t("התאריך כבר עבר"));
    return { type: "date", date: at };
  }
  const seconds = Math.round(Number(args.inSeconds));
  if (!(seconds >= 1) || seconds > 60 * 60 * 24 * 366) throw new Error(t("זמן לא תקין"));
  return { type: "timeInterval", seconds, repeats: false };
}

/** A short tone as a WAV file (base64): a sine wave with soft edges. Pure. */
export function toneWav(frequency = 880, ms = 200, volume = 0.5) {
  const rate = 22050;
  const f = Math.max(50, Math.min(Number(frequency) || 880, 8000));
  const n = Math.round((Math.max(20, Math.min(Number(ms) || 200, 5000)) / 1000) * rate);
  const vol = Math.max(0, Math.min(Number(volume) || 0.5, 1));
  const bytes = new Uint8Array(44 + n * 2);
  const view = new DataView(bytes.buffer);
  const text = (at, s) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + n * 2, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, n * 2, true);
  const fade = Math.min(n / 2, rate * 0.01);
  for (let i = 0; i < n; i++) {
    const edge = Math.min(1, i / fade, (n - 1 - i) / fade);
    view.setInt16(44 + i * 2, Math.round(Math.sin((2 * Math.PI * f * i) / rate) * 32767 * vol * edge), true);
  }
  let bin = "";
  for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  return globalThis.btoa(bin);
}

// ---- reminders ----
async function remind(args, ctx) {
  phoneOnly();
  const Notifications = load(() => require("expo-notifications"));
  const mine = async () =>
    (await Notifications.getAllScheduledNotificationsAsync()).filter((n) => n?.content?.data?.appId === ctx.appId);
  const op = String(args.op || "add");
  if (op === "list") {
    return (await mine()).map((n) => ({
      id: n.content.data.key || n.identifier,
      title: n.content.data.title ?? n.content.title ?? "",
      body: n.content.body || "",
      when: n.content.data.when || null,
    }));
  }
  if (op === "cancel") {
    const all = await mine();
    const gone = args.id == null ? all : all.filter((n) => n.content.data.key === String(args.id));
    await Promise.all(gone.map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
    return gone.length;
  }
  if (op === "status") return ctx.notificationsOn ? !!ctx.notificationsOn() : false;
  if (op === "send") {
    // Now: shown at once with the app's name and picture.
    const app = await notifyingApp(ctx);
    const { sendAppNotification } = require("./appNotifications.js");
    await sendAppNotification(app, args);
    return true;
  }
  const trigger = reminderTrigger(args);
  const key = args.id == null ? `r${Date.now().toString(36)}` : cleanKey(args.id);
  const app = await notifyingApp(ctx);
  const all = await mine();
  // The same id again replaces the old reminder.
  await Promise.all(all.filter((n) => n.content.data.key === key).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
  if (all.length >= MAX_REMINDERS) throw new Error(t("יותר מדי תזכורות לאפליקציה אחת ({0})", MAX_REMINDERS));
  const when = trigger.type === "date" ? { at: trigger.date } : trigger.type === "timeInterval" ? { at: Date.now() + trigger.seconds * 1000 } : trigger;
  const { scheduleAppNotification } = require("./appNotifications.js");
  await scheduleAppNotification(app, args, trigger.type === "date" ? { type: "date", date: new Date(trigger.date) } : trigger, { key, when });
  return { id: key };
}

/**
 * The app that wants to notify, once its notifications are on (the user is
 * asked the first time). ctx.notifyApp comes from the open app's screen.
 */
async function notifyingApp(ctx) {
  const app = ctx.notifyApp ? await ctx.notifyApp() : null;
  if (!app) throw new Error(t("לא ניתנה הרשאה"));
  return app;
}

// ---- sound ----
async function sound(args) {
  phoneOnly();
  const Audio = load(() => require("expo-audio"));
  const FileSystem = load(() => require("expo-file-system/legacy"));
  let uri;
  if (String(args.op) === "play") {
    const b64 = String(args.base64 || "");
    if (!b64 || b64.length > MAX_FILE * 1.4) throw new Error(t("קובץ הקול חסר או גדול מדי"));
    const ext = /^(mp3|wav|m4a|aac)$/.test(String(args.type)) ? String(args.type) : "mp3";
    uri = `${FileSystem.cacheDirectory}app-sound-${Date.now().toString(36)}.${ext}`;
    await FileSystem.writeAsStringAsync(uri, b64, { encoding: "base64" });
  } else {
    const f = Math.round(Number(args.frequency) || 880);
    const ms = Math.round(Number(args.ms) || 200);
    uri = `${FileSystem.cacheDirectory}app-tone-${f}-${ms}.wav`;
    const info = await FileSystem.getInfoAsync(uri);
    if (!info.exists) await FileSystem.writeAsStringAsync(uri, toneWav(f, ms, args.volume), { encoding: "base64" });
  }
  const player = Audio.createAudioPlayer({ uri });
  const done = () => {
    try {
      player.remove();
    } catch {}
  };
  player.addListener?.("playbackStatusUpdate", (s) => s?.didJustFinish && done());
  setTimeout(done, 30000);
  player.play();
  return true;
}

// ---- scanning a QR code or barcode ----
let scanning = null;
async function scanCode(args) {
  phoneOnly();
  const { CameraView } = load(() => require("expo-camera"));
  if (!CameraView?.isModernBarcodeScannerAvailable) throw new Error(t("אין סורק קודים בטלפון הזה"));
  if (scanning) throw new Error(t("סריקה כבר פתוחה"));
  const types = Array.isArray(args.types) && args.types.length ? args.types.map(String).slice(0, 12) : ["qr"];
  scanning = new Promise((resolve, reject) => {
    let sub = null;
    const end = (value, err) => {
      sub?.remove?.();
      scanning = null;
      if (err) reject(err);
      else resolve(value);
    };
    sub = CameraView.onModernBarcodeScanned((e) => {
      CameraView.dismissScanner?.().catch?.(() => {});
      end({ data: String(e?.data ?? ""), type: String(e?.type ?? "") });
    });
    // Closed without a code: the scanner's promise ends on Android; on the
    // iPhone the app asks again, so a wait that never ends is cut off here.
    CameraView.launchScanner({ barcodeTypes: types, isGuidanceEnabled: true }).then(
      () => Platform.OS === "android" && setTimeout(() => scanning && end(null), 300),
      (e) => end(null, e),
    );
    setTimeout(() => scanning && end(null), 120000);
  });
  return scanning;
}

// ---- the app's own files ----
async function files(args, ctx) {
  const op = String(args.op || "");
  if (op === "pick") {
    const Picker = load(() => require("expo-document-picker"));
    const FileSystem = load(() => require("expo-file-system/legacy"));
    const r = await Picker.getDocumentAsync({ type: Array.isArray(args.types) && args.types.length ? args.types.map(String) : "*/*", copyToCacheDirectory: true });
    const a = r?.assets?.[0];
    if (r?.canceled || !a) return null;
    if ((a.size || 0) > MAX_FILE) throw new Error(t("הקובץ גדול מדי (עד 5MB)"));
    const asText = args.as !== "base64";
    const out = { name: a.name || "", size: a.size || 0, type: a.mimeType || "" };
    if (Platform.OS === "web" && a.file) {
      if (asText) out.text = await a.file.text();
      else out.base64 = String(await new Promise((res, rej) => {
        const fr = new FileReader();
        fr.onload = () => res(String(fr.result).split(",")[1] || "");
        fr.onerror = rej;
        fr.readAsDataURL(a.file);
      }));
      return out;
    }
    if (asText) out.text = await FileSystem.readAsStringAsync(a.uri);
    else out.base64 = await FileSystem.readAsStringAsync(a.uri, { encoding: "base64" });
    return out;
  }
  phoneOnly();
  if (!ctx.appId) throw new Error(t("רק אפליקציה שמורה יכולה לשמור קבצים"));
  const FileSystem = load(() => require("expo-file-system/legacy"));
  await require("./miniAppFiles.js").appsDirReady();
  const dir = `${FileSystem.documentDirectory}apps/${ctx.appId}/files/`;
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
  if (op === "list") {
    const names = await FileSystem.readDirectoryAsync(dir);
    return Promise.all(
      names.sort().map(async (name) => {
        const info = await FileSystem.getInfoAsync(dir + name);
        return { name, size: info.size || 0, modified: info.modificationTime ? Math.round(info.modificationTime * 1000) : null };
      }),
    );
  }
  const path = dir + cleanFileName(args.name);
  if (op === "write") {
    const base64 = args.base64 != null;
    const content = String(base64 ? args.base64 : args.text ?? "");
    if (content.length > MAX_FILE * (base64 ? 1.4 : 1)) throw new Error(t("הקובץ גדול מדי (עד 5MB)"));
    await FileSystem.writeAsStringAsync(path, content, base64 ? { encoding: "base64" } : undefined);
    return true;
  }
  const info = await FileSystem.getInfoAsync(path);
  if (op === "exists") return !!info.exists;
  if (op === "delete") {
    await FileSystem.deleteAsync(path, { idempotent: true });
    return true;
  }
  if (!info.exists) throw new Error(t("אין קובץ בשם {0}", args.name));
  if (op === "read") return FileSystem.readAsStringAsync(path, args.as === "base64" ? { encoding: "base64" } : undefined);
  if (op === "share") {
    const Sharing = load(() => require("expo-sharing"));
    await Sharing.shareAsync(path);
    return true;
  }
  throw new Error(t("פעולה לא מוכרת: {0}", op));
}

// ---- other apps: a list, opening one with values, and messages ----
const launches = {}; // appId -> what it was opened with, read once
const INBOX_KEY = "app_inbox";
const MAX_INBOX = 50;
/** Opens an app with values, as api.apps.launch() gives them (a widget button's action). */
export function setLaunch(appId, launch) {
  if (appId) launches[appId] = launch;
}
/** True when the app has a launch waiting (it was opened with something to read). */
export const hasLaunch = (appId) => !!appId && appId in launches;
export function takeLaunch(appId) {
  const v = launches[appId] ?? null;
  delete launches[appId];
  return v;
}
const plainJson = (v) => {
  const text = JSON.stringify(v ?? null);
  if (text.length > 100000) throw new Error(t("ההודעה גדולה מדי"));
  return JSON.parse(text);
};
async function apps(args, ctx) {
  const list = (ctx.apps?.() || []).map((a) => ({ id: a.id, name: a.name || "", emoji: a.emoji || "", color: a.color || "" }));
  const op = String(args.op || "list");
  if (op === "list") return list.filter((a) => a.id !== ctx.appId);
  if (op === "launch") return takeLaunch(ctx.appId);
  const AsyncStorage = require("@react-native-async-storage/async-storage").default;
  const readInbox = async () => {
    try {
      return JSON.parse((await AsyncStorage.getItem(INBOX_KEY)) || "{}") || {};
    } catch {
      return {};
    }
  };
  if (op === "inbox") {
    const all = await readInbox();
    const mine = all[ctx.appId] || [];
    if (mine.length && args.keep !== true) {
      delete all[ctx.appId];
      await AsyncStorage.setItem(INBOX_KEY, JSON.stringify(all));
    }
    return mine;
  }
  const want = String(args.app || "");
  const target = list.find((a) => a.id === want) || list.find((a) => a.name === want);
  if (!target) throw new Error(t("אין אפליקציה בשם {0}", want.slice(0, 40)));
  const me = list.find((a) => a.id === ctx.appId);
  if (op === "send") {
    const all = await readInbox();
    const box = all[target.id] || [];
    box.push({ from: { id: ctx.appId || null, name: me?.name || "" }, message: plainJson(args.message), at: Date.now() });
    all[target.id] = box.slice(-MAX_INBOX);
    await AsyncStorage.setItem(INBOX_KEY, JSON.stringify(all));
    return true;
  }
  if (op === "open") {
    launches[target.id] = { from: { id: ctx.appId || null, name: me?.name || "" }, params: plainJson(args.params) };
    ctx.openApp?.(target.id);
    return true;
  }
  throw new Error(t("פעולה לא מוכרת: {0}", op));
}

// ---- salary values of any month, and the jobs ----
function salary(args, ctx) {
  const op = String(args.op || "month");
  if (op === "jobs") return ctx.salary?.jobs?.() || [];
  if (op === "month") {
    const year = Number(args.year);
    const month = Number(args.month);
    if (!Number.isInteger(year) || year < 2000 || year > 2100 || !Number.isInteger(month) || month < 1 || month > 12) {
      throw new Error(t("תאריך לא תקין"));
    }
    const out = ctx.salary?.month?.(year, month);
    if (!out) throw new Error(t("נתוני המשכורת לא זמינים כאן"));
    return JSON.parse(JSON.stringify(out));
  }
  throw new Error(t("פעולה לא מוכרת: {0}", op));
}

// ---- the app's home screen widget (engine/appWidgets.js) ----
function widget(args, ctx) {
  const op = String(args.op || "get");
  const w = ctx.widget;
  if (!w) throw new Error(t("לאפליקציה הזו אין ווידג׳ט"));
  if (op === "get") return w.get() ?? null;
  if (op === "clear") {
    w.set(null);
    return true;
  }
  if (op === "set") {
    const { cleanWidget } = require("./appWidgets.js");
    const spec = cleanWidget(args.widget);
    if (!spec) throw new Error(t("הווידג׳ט ריק: צריך לפחות פריט אחד"));
    w.set(spec);
    return spec;
  }
  throw new Error(t("פעולה לא מוכרת: {0}", op));
}

export const EXTRA_KINDS = { remind, sound, scanCode, files, apps, salary, widget };
