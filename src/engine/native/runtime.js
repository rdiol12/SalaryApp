/**
 * The native bridge for apps in "האפליקציות שלי": an app calls any iPhone
 * (Objective-C) or Android (Java) class and method by name, with nothing to
 * compile. The work is done by modules/native-plugins (SARuntime.m on iOS,
 * JavaRuntime.kt on Android); an older build doesn't have it, and then a
 * clear message comes back.
 *
 * Objects that aren't plain values stay on the native side and come back as
 * { __ref, class, description }. Each app's refs are released when it closes.
 */
import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo-modules-core";
import { t } from "../../i18n";

const onPhone = Platform.OS === "ios" || Platform.OS === "android";
const Native = onPhone ? requireOptionalNativeModule("NativePlugins") : null;

export const RUNTIME_OPS = ["call", "new", "get", "set", "methods", "exists", "symbol", "release", "releaseAll", "context", "activity"];
export const runtimeLang = () => (Platform.OS === "ios" ? "objc" : Platform.OS === "android" ? "java" : null);

/** Checks and cleans one request from an app. Pure (given the platform's language). */
export function cleanRuntimeRequest(args = {}, lang = runtimeLang()) {
  const want = String(args.lang || "");
  if (want !== "objc" && want !== "java") throw new Error(t("שפה לא מוכרת: {0}", want));
  if (want !== lang) throw new Error(want === "objc" ? t("objc עובד רק באייפון") : t("java עובד רק באנדרואיד"));
  const op = String(args.op || "");
  if (!RUNTIME_OPS.includes(op)) throw new Error(t("פעולה לא מוכרת: {0}", op));
  if (op === "symbol" && lang !== "objc") throw new Error(t("objc עובד רק באייפון"));
  const req = { op };
  if ((op === "context" || op === "activity") && lang !== "java") throw new Error(t("java עובד רק באנדרואיד"));
  if (args.target != null) {
    const tg = args.target;
    if (tg && typeof tg.class === "string") req.target = { class: tg.class };
    else if (tg && typeof tg.ref === "string") req.target = { ref: tg.ref };
    else if (tg && tg.context === true) req.target = { context: true };
    else if (tg && tg.activity === true) req.target = { activity: true };
    else throw new Error(t("חסר על מה לקרוא"));
  }
  if (["call", "get", "set"].includes(op) && !req.target) throw new Error(t("חסר על מה לקרוא"));
  if (op === "call") {
    const name = String(args.name || "");
    if (!name) throw new Error(t("חסר שם של פעולה"));
    if (lang === "objc") req.selector = name;
    else req.method = name;
  }
  if (op === "new") {
    req.class = String(args.class || "");
    if (args.init) req.init = String(args.init);
  }
  if (op === "methods" || op === "exists") req.class = String(args.class || "");
  if (op === "symbol") req.name = String(args.name || "");
  if (op === "get" || op === "set") req.key = String(args.key || "");
  if (op === "set") req.value = args.value === undefined ? null : args.value;
  if (op === "release") req.refs = (Array.isArray(args.refs) ? args.refs : []).map(String);
  req.args = Array.isArray(args.args) ? args.args : [];
  if (typeof args.main === "boolean") req.main = args.main;
  return req;
}

/** Refs each app holds, to release when it closes. */
const owned = new Map();
function remember(appId, value, seen = 0) {
  if (!appId || value == null || typeof value !== "object" || seen > 4) return;
  if (typeof value.__ref === "string") {
    if (!owned.has(appId)) owned.set(appId, new Set());
    owned.get(appId).add(value.__ref);
    return;
  }
  for (const v of Array.isArray(value) ? value : Object.values(value)) remember(appId, v, seen + 1);
}

export const runtimeSupported = () => !!Native?.runtime;

/** Runs one request from an app (already allowed by the user). */
export async function runRuntime(args, appId) {
  if (!onPhone) throw new Error(t("זה עובד רק בטלפון"));
  if (!Native?.runtime) throw new Error(t("צריך גרסה חדשה של SalaryApp פעם אחת, עם הגישה הישירה לטלפון"));
  const req = cleanRuntimeRequest(args);
  const out = JSON.parse(await Native.runtime(JSON.stringify(req)));
  if (!out || !out.ok) throw new Error(out?.error || t("לא הייתה תשובה"));
  remember(appId, out.value);
  return out.value;
}

/** Lets go of every native object an app still holds (when it closes). */
export async function releaseApp(appId) {
  const refs = owned.get(appId);
  owned.delete(appId);
  if (!refs?.size || !Native?.runtime) return;
  try {
    await Native.runtime(JSON.stringify({ op: "release", refs: [...refs] }));
  } catch {
    // Nothing to do: the objects stay until SalaryApp restarts.
  }
}
