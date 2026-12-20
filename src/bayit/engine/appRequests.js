/**
 * What an app built in "האפליקציות שלי" can ask for while it runs (React
 * apps: api.fetch, api.device.*), answered here in the app, never inside
 * the sandbox. The internet only for apps the user allowed; phone features
 * ask the phone's own permission the first time.
 *
 * Packages load when first used, so an older build (without them) gives a
 * clear "needs a new version" answer instead of failing at start.
 */
import { Platform } from "react-native";
import { keepImage } from "./miniAppFiles.js";
import { t } from "../../shared/i18n";

export const MAX_RESPONSE = 2 * 1024 * 1024;
export const FETCH_TIMEOUT_MS = 20000;

const load = (get) => {
  try {
    return get();
  } catch {
    throw new Error(t("צריך גרסה חדשה של בית בשביל זה"));
  }
};
const denied = () => new Error(t("לא ניתנה הרשאה"));

/** Only http(s) addresses; no files, no app links. Pure. */
export function cleanFetchRequest(args = {}) {
  const url = String(args.url || "");
  if (!/^https?:\/\/[^\s]+$/i.test(url)) throw new Error(t("כתובת לא תקינה: {0}", url.slice(0, 80)));
  const method = String(args.method || "GET").toUpperCase();
  if (!["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"].includes(method)) throw new Error(t("כתובת לא תקינה: {0}", method));
  const headers = {};
  for (const [k, v] of Object.entries(args.headers || {})) headers[String(k)] = String(v);
  const body = args.body == null || method === "GET" || method === "HEAD" ? undefined : String(args.body);
  return { url, method, headers, body };
}

/**
 * Answers one request. ctx: { appId, allowInternet, allowNative: () => Promise<boolean> }.
 * Resolves with a plain value; rejects with an Error the app's code sees.
 */
export async function handleAppRequest(kind, args = {}, ctx = {}) {
  switch (kind) {
    case "fetch": {
      const req = cleanFetchRequest(args);
      if (!(await ctx.allowInternet?.())) throw new Error(t("לאפליקציה הזו אין גישה לאינטרנט"));
      const ctrl = typeof AbortController === "function" ? new AbortController() : null;
      const timer = setTimeout(() => ctrl?.abort(), FETCH_TIMEOUT_MS);
      try {
        const res = await fetch(req.url, { method: req.method, headers: req.headers, body: req.body, signal: ctrl?.signal });
        const text = await res.text();
        if (text.length > MAX_RESPONSE) throw new Error(t("התשובה גדולה מדי"));
        const headers = {};
        res.headers?.forEach?.((v, k) => {
          headers[k] = v;
        });
        return { status: res.status, url: res.url || req.url, headers, text };
      } catch (e) {
        if (e?.name === "AbortError") throw new Error(t("אין תשובה מהאינטרנט"));
        throw e;
      } finally {
        clearTimeout(timer);
      }
    }
    case "location": {
      const Location = load(() => require("expo-location"));
      const { granted } = await Location.requestForegroundPermissionsAsync();
      if (!granted) throw denied();
      const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      return {
        latitude: p.coords.latitude,
        longitude: p.coords.longitude,
        accuracy: p.coords.accuracy,
        altitude: p.coords.altitude,
        at: p.timestamp,
      };
    }
    case "motion": {
      const { Accelerometer } = load(() => require("expo-sensors"));
      if (!(await Accelerometer.isAvailableAsync())) throw new Error(t("אין חיישן תנועה בטלפון הזה"));
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          sub.remove();
          reject(new Error(t("אין חיישן תנועה בטלפון הזה")));
        }, 2000);
        const sub = Accelerometer.addListener((v) => {
          clearTimeout(timer);
          sub.remove();
          resolve({ x: v.x, y: v.y, z: v.z });
        });
      });
    }
    case "takePhoto": {
      const ImagePicker = load(() => require("expo-image-picker"));
      if (Platform.OS !== "web") {
        const { granted } = await ImagePicker.requestCameraPermissionsAsync();
        if (!granted) throw denied();
      }
      const r = await ImagePicker.launchCameraAsync({ quality: 0.7 });
      if (r.canceled || !r.assets?.[0]) return null;
      return { uri: await keepImage(ctx.appId, r.assets[0].uri) };
    }
    case "pickContact": {
      const Contacts = load(() => require("expo-contacts"));
      const c = await Contacts.presentContactPickerAsync();
      if (!c) return null;
      return {
        name: c.name || [c.firstName, c.lastName].filter(Boolean).join(" "),
        phones: (c.phoneNumbers || []).map((p) => p.number).filter(Boolean),
        emails: (c.emails || []).map((e) => e.email).filter(Boolean),
      };
    }
    case "addToCalendar": {
      const Calendar = load(() => require("expo-calendar"));
      const start = new Date(args.start || Date.now());
      const end = new Date(args.end || start.getTime() + 60 * 60 * 1000);
      const r = await Calendar.createEventInCalendarAsync({
        title: String(args.title || ""),
        startDate: start,
        endDate: end,
        notes: args.notes ? String(args.notes) : undefined,
        location: args.location ? String(args.location) : undefined,
      });
      return { action: r?.action || "done" };
    }
    case "clipboardGet": {
      const Clipboard = load(() => require("expo-clipboard"));
      return Clipboard.getStringAsync();
    }
    case "clipboardSet": {
      const Clipboard = load(() => require("expo-clipboard"));
      await Clipboard.setStringAsync(String(args.text ?? ""));
      return true;
    }
    case "plugin": {
      // A compiled plugin (Swift / Kotlin) loaded while SalaryApp runs.
      const { callPlugin } = require("./native/pluginStore.js");
      return callPlugin(String(args.name || ""), args.input ?? null);
    }
    case "runtime": {
      // iPhone / Android classes and methods by name, with nothing compiled.
      // Only for apps the user allowed (asked once, like the internet).
      const { cleanRuntimeRequest, runRuntime, runtimeLang } = require("./native/runtime.js");
      cleanRuntimeRequest(args, runtimeLang());
      if (!(await ctx.allowNative?.())) throw new Error(t("לאפליקציה הזו אין גישה ישירה לטלפון"));
      return runRuntime(args, ctx.appId, ctx.onNativeEvent);
    }
    case "swift": {
      // Swift-only Apple frameworks (CryptoKit, Apple Intelligence), compiled in once.
      const { cleanSwiftRequest, runSwift } = require("./native/swiftKit.js");
      return runSwift(cleanSwiftRequest(args));
    }
    case "native": {
      // A native package compiled into this build (see engine/native).
      const { callNative } = require("./native/nativeBridge.js");
      return callNative(String(args.pkg || ""), String(args.path || ""), Array.isArray(args.args) ? args.args : []);
    }
    default: {
      // Reminders, sounds, scanning, files, other apps, salary values (appExtras.js).
      const { EXTRA_KINDS } = require("./appExtras.js");
      if (Object.prototype.hasOwnProperty.call(EXTRA_KINDS, kind)) return EXTRA_KINDS[kind](args, ctx);
      // Badge, Siri actions, Live Activity, share menu (appSystem.js).
      const { SYSTEM_KINDS } = require("./appSystem.js");
      if (Object.prototype.hasOwnProperty.call(SYSTEM_KINDS, kind)) return SYSTEM_KINDS[kind](args, ctx);
      throw new Error(t("בקשה לא מוכרת: {0}", kind));
    }
  }
}
