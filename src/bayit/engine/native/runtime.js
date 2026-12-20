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
import { t } from "../../../shared/i18n";
import { cleanSwiftArg, cleanSwiftReturn, swiftAutoCall, swiftAutoNeedsOwner, swiftProtocolSymbols, swiftSignature, swiftTypeNames } from "./swiftNames";

const onPhone = Platform.OS === "ios" || Platform.OS === "android";
const Native = onPhone ? requireOptionalNativeModule("NativePlugins") : null;

export const RUNTIME_OPS = [
  "call", "new", "get", "set", "methods", "exists", "symbol", "release", "releaseAll", "context", "activity",
  "block", "delegate", "loadFramework", "proxy",
  "swiftFind", "swiftType", "swiftWitness", "swiftCall", "swiftName", "swiftAuto",
  "find",
];
const SWIFT_OPS = ["swiftFind", "swiftType", "swiftWitness", "swiftCall", "swiftName", "swiftAuto"];
const OBJC_ONLY = ["symbol", "block", "delegate", "loadFramework", ...SWIFT_OPS];
const JAVA_ONLY = ["context", "activity", "proxy", "find"];
const CALLBACK_ID = /^cb_[A-Za-z0-9_]{1,40}$/;
const strings = (a, max = 40) => (Array.isArray(a) ? a.slice(0, max).map(String) : []);
export const runtimeLang = () => (Platform.OS === "ios" ? "objc" : Platform.OS === "android" ? "java" : null);

/** A Swift function by name (SASwiftCall.m): finding it, its types, and the call itself. */
function cleanSwiftOp(op, args) {
  const noType = (name) => t("אין ב-Swift סוג בשם {0}", name);
  if (op === "swiftFind") {
    return { op, image: String(args.image || "").slice(0, 80), query: String(args.query || "").slice(0, 120), limit: Math.min(Math.max(Math.trunc(Number(args.limit)) || 60, 1), 500) };
  }
  const typed = () => {
    const names = swiftTypeNames(args.type);
    if (!names.length) throw new Error(noType(String(args.type)));
    return names;
  };
  if (op === "swiftType") return { op, type: typed() };
  if (op === "swiftWitness") {
    const protocol = swiftProtocolSymbols(args.protocol);
    if (!protocol.length) throw new Error(noType(String(args.protocol)));
    return { op, type: typed(), protocol };
  }
  const symbol = String(args.symbol || "");
  if (!/^\$[sS][A-Za-z0-9_$.]{2,1000}$/.test(symbol)) throw new Error(t("פונקציית Swift נקראת לפי הסמל שלה ($s...). swift.find מוצא אותו"));
  if (op === "swiftName") return { op, symbol };
  const list = Array.isArray(args.args) ? args.args : [];
  if (list.length > 24) throw new Error(t("יותר מדי ערכים לפונקציה"));
  const extras = {};
  // Where an async function's answer goes.
  if (CALLBACK_ID.test(String(args.callback || ""))) extras.callback = String(args.callback);
  if (typeof args.owned === "boolean") extras.owned = args.owned;
  if (typeof args.main === "boolean") extras.main = args.main;
  // swiftAuto: plain values; the phone's name for the function says what they are (see runRuntime).
  if (op === "swiftAuto") return { op, symbol, args: list, self: args.self === undefined ? null : args.self, ...extras };
  const req = { op, symbol, args: list.map((a) => cleanSwiftArg(a, noType)), returns: cleanSwiftReturn(args.returns, noType), ...extras };
  if (args.self != null) req.self = cleanSwiftArg(args.self, noType);
  return req;
}

/** Checks and cleans one request from an app. Pure (given the platform's language). */
export function cleanRuntimeRequest(args = {}, lang = runtimeLang()) {
  const want = String(args.lang || "");
  if (want !== "objc" && want !== "java") throw new Error(t("שפה לא מוכרת: {0}", want));
  if (want !== lang) throw new Error(want === "objc" ? t("objc עובד רק באייפון") : t("java עובד רק באנדרואיד"));
  const op = String(args.op || "");
  if (!RUNTIME_OPS.includes(op)) throw new Error(t("פעולה לא מוכרת: {0}", op));
  if (OBJC_ONLY.includes(op) && lang !== "objc") throw new Error(t("objc עובד רק באייפון"));
  if (JAVA_ONLY.includes(op) && lang !== "java") throw new Error(t("java עובד רק באנדרואיד"));
  const req = { op };
  if (["block", "delegate", "proxy"].includes(op)) {
    // A callback: calls from the phone go back to the app under this id.
    if (!CALLBACK_ID.test(String(args.callback || ""))) throw new Error(t("חסר על מה לקרוא"));
    req.callback = String(args.callback);
    if (op === "block") req.shape = String(args.shape || "");
    if (op === "delegate") {
      req.protocols = strings(args.protocols);
      req.selectors = strings(args.selectors, 200);
      if (args.types && typeof args.types === "object") req.types = Object.fromEntries(Object.entries(args.types).map(([k, v]) => [k, String(v)]));
    }
    if (op === "proxy") req.interfaces = strings(args.interfaces);
    if (args.returns && typeof args.returns === "object") req.returns = args.returns;
    return req;
  }
  if (op === "loadFramework") return { op, name: String(args.name || "") };
  // Kotlin / Java functions packed into SalaryApp, by name (JavaRuntime.kt).
  if (op === "find") return { op, query: String(args.query || "").slice(0, 120), package: String(args.package || "").slice(0, 200), limit: Math.min(Math.max(Math.trunc(Number(args.limit)) || 60, 1), 500) };
  if (SWIFT_OPS.includes(op)) return cleanSwiftOp(op, args);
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
/** Callbacks: id -> { appId, deliver(event) }. */
const callbacks = new Map();
let listening = false;
function listen() {
  if (listening || !Native?.addListener) return;
  listening = true;
  Native.addListener("runtimeEvent", (e) => {
    let msg = null;
    try {
      msg = JSON.parse(e?.json || "null");
    } catch {
      return;
    }
    const cb = msg && callbacks.get(msg.callback);
    if (!cb) return;
    remember(cb.appId, msg.args);
    cb.deliver({ id: msg.callback, name: msg.selector || msg.method || null, args: msg.args || [] });
  });
}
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

/** Runs one request from an app (already allowed by the user). deliver: sends a callback's calls to the app. */
export async function runRuntime(args, appId, deliver) {
  if (!onPhone) throw new Error(t("זה עובד רק בטלפון"));
  if (!Native?.runtime) throw new Error(t("צריך גרסה חדשה של SalaryApp פעם אחת, עם הגישה הישירה לטלפון"));
  let req = cleanRuntimeRequest(args);
  if (SWIFT_OPS.includes(req.op) && !(Native.bridgeVersion >= 5)) throw new Error(t("צריך גרסה חדשה של SalaryApp פעם אחת, עם הקריאה לפונקציות Swift"));
  if (req.op === "find" && !(Native.bridgeVersion >= 5)) throw new Error(t("צריך גרסה חדשה של SalaryApp פעם אחת, עם החיפוש של פונקציות Kotlin"));
  if (req.op === "swiftAuto") req = await describeSwiftCall(req, (r) => ask({ ...r, owner: String(appId || "") }));
  if (req.callback) {
    if (typeof deliver !== "function") throw new Error(t("לא הייתה תשובה"));
    listen();
    callbacks.set(req.callback, { appId, deliver });
  }
  req.owner = String(appId || "");
  let value;
  try {
    value = await ask(req);
  } catch (e) {
    if (SWIFT_OPS.includes(req.op) && req.callback) callbacks.delete(req.callback);
    throw e;
  }
  // A Swift call that already answered has nothing more to say.
  if (SWIFT_OPS.includes(req.op) && req.callback && !(value && value.__swiftPending)) callbacks.delete(req.callback);
  remember(appId, value);
  return value;
}

async function ask(req) {
  const out = JSON.parse(await Native.runtime(JSON.stringify(req)));
  if (!out || !out.ok) throw new Error(out?.error || t("לא הייתה תשובה"));
  return out.value;
}

/**
 * swift.auto: the phone gives the function's readable name, and that says what
 * each value is. ask(request) asks the phone. Returns a full swiftCall request.
 */
export async function describeSwiftCall(req, askPhone) {
  const info = await askPhone({ op: "swiftName", symbol: req.symbol });
  if (!info) throw new Error(t("אין פונקציית Swift עם הסמל {0}", req.symbol));
  const sig = swiftSignature(info.name);
  if (!sig) throw new Error(t("אי אפשר לנחש לבד איך קוראים ל-{0}. צריך לתאר את הקריאה עם swift.fn", info.name));
  const owner = swiftAutoNeedsOwner(sig) ? await askPhone({ op: "swiftType", type: swiftTypeNames(sig.owner) }) : null;
  if (swiftAutoNeedsOwner(sig) && !owner) throw new Error(t("אין ב-Swift סוג בשם {0}", sig.owner));
  let call;
  try {
    call = swiftAutoCall(sig, req.args, req.self, owner);
  } catch (e) {
    throw new Error(t("הערכים לא מתאימים לפונקציה: {0}", info.name));
  }
  const { op: _op, symbol: _symbol, args: _args, self: _self, ...extras } = req;
  return cleanSwiftOp("swiftCall", { ...extras, symbol: req.symbol, ...call });
}

/** Lets go of every native object an app still holds (when it closes). */
export async function releaseApp(appId) {
  for (const [id, cb] of callbacks) if (cb.appId === appId) callbacks.delete(id);
  const refs = owned.get(appId);
  owned.delete(appId);
  if (!refs?.size || !Native?.runtime) return;
  try {
    await Native.runtime(JSON.stringify({ op: "release", refs: [...refs] }));
  } catch {
    // Nothing to do: the objects stay until SalaryApp restarts.
  }
}

/**
 * If SalaryApp crashed inside a native call last time: { owner (app id), call }.
 * Asked once at launch; the app's direct access is then turned off.
 */
export async function lastNativeCrash() {
  if (!Native?.runtime) return null;
  try {
    const out = JSON.parse(await Native.runtime(JSON.stringify({ op: "lastCrash" })));
    return out?.ok && out.value && out.value.owner ? out.value : null;
  } catch {
    return null;
  }
}
