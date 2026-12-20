/**
 * Native packages (Swift / Kotlin) that this build of SalaryApp was compiled
 * with (nativePackages.generated.js), for apps in "האפליקציות שלי".
 *
 * Apps run in the sandbox, so they never touch a native package directly:
 *  - describeNative() tells the sandbox what each package has: functions
 *    (called with a request, answered here), components (drawn here by
 *    ReactTree), constants and objects of functions one level deep;
 *  - callNative(pkg, path, args) runs one function and returns a plain value;
 *  - nativeComponent(pkg, name) is the real component for ReactTree.
 */
import { NATIVE_PACKAGES as BUILD_PACKAGES } from "./nativePackages.generated.js";
import { BUILTIN_PACKAGES } from "./builtinPackages.js";

// The packages of every build (Expo UI), then the ones this build added.
const NATIVE_PACKAGES = { ...BUILTIN_PACKAGES, ...BUILD_PACKAGES };
import { t } from "../../../shared/i18n";

const loaded = {};
function load(pkg, list = NATIVE_PACKAGES) {
  if (!list[pkg]) throw new Error(t("{0} לא נמצאת בגרסה הזו של SalaryApp. מוסיפים אותה לבנייה הבאה.", pkg));
  if (!loaded[pkg]) {
    try {
      const m = list[pkg].load();
      loaded[pkg] = { mod: m && m.__esModule && m.default && Object.keys(m).length === 1 ? m.default : m };
    } catch (e) {
      loaded[pkg] = { error: String(e?.message || e) };
    }
  }
  if (loaded[pkg].error) throw new Error(t("{0} לא נטענה: {1}", pkg, loaded[pkg].error));
  return loaded[pkg].mod;
}

const isComponent = (key, v) =>
  /^[A-Z]/.test(key) &&
  (typeof v === "function" || (v && typeof v === "object" && typeof v.$$typeof === "symbol")) &&
  !(typeof v === "function" && /^[A-Z][A-Z0-9_]+$/.test(key));

/** A JSON-safe copy: no functions, no cycles, not too deep. */
export function toPlain(v, depth = 0, seen = new Set()) {
  if (v == null || typeof v === "number" || typeof v === "string" || typeof v === "boolean") return v ?? null;
  if (typeof v === "bigint") return String(v);
  if (typeof v === "function" || typeof v === "symbol" || depth > 6) return undefined;
  if (v instanceof Date) return v.toISOString();
  if (seen.has(v)) return undefined;
  seen.add(v);
  if (Array.isArray(v)) return v.slice(0, 5000).map((x) => toPlain(x, depth + 1, seen) ?? null);
  const out = {};
  for (const k of Object.keys(v).slice(0, 500)) {
    const x = toPlain(v[k], depth + 1, seen);
    if (x !== undefined) out[k] = x;
  }
  return out;
}

/** What one package has, for the sandbox. */
export function describeModule(mod) {
  const out = { functions: [], components: [], values: {}, objects: {} };
  for (const key of Object.keys(mod || {})) {
    if (key === "__esModule" || key === "default") continue;
    const v = mod[key];
    if (isComponent(key, v)) out.components.push(key);
    else if (typeof v === "function") out.functions.push(key);
    else if (v && typeof v === "object") {
      const fns = Object.keys(v).filter((k) => typeof v[k] === "function");
      if (fns.length) out.objects[key] = { functions: fns, values: toPlain(Object.fromEntries(Object.keys(v).filter((k) => typeof v[k] !== "function").map((k) => [k, v[k]]))) || {} };
      else {
        const p = toPlain(v);
        if (p !== undefined) out.values[key] = p;
      }
    } else if (v !== undefined) out.values[key] = toPlain(v);
  }
  // The default export: a component (like react-native-maps' MapView) or a function.
  if (mod && isComponent("Default", mod.default)) out.components.push("default");
  else if (mod && typeof mod.default === "function") out.functions.push("default");
  return out;
}

/** { [pkg]: { version, functions, components, values, objects } } of this build. */
export function describeNative(list = NATIVE_PACKAGES) {
  const out = {};
  for (const [pkg, info] of Object.entries(list)) {
    try {
      out[pkg] = { version: info.version, ...describeModule(load(pkg, list)) };
    } catch (e) {
      out[pkg] = { version: info.version, error: String(e?.message || e), functions: [], components: [], values: {}, objects: {} };
    }
  }
  return out;
}

export const nativeVersions = (list = NATIVE_PACKAGES) => Object.fromEntries(Object.entries(list).map(([n, p]) => [n, p.version]));

/** Runs pkg.path(...args) ("fn" or "Obj.fn") and answers with a plain value. */
export async function callNative(pkg, path, args = [], list = NATIVE_PACKAGES) {
  const mod = load(pkg, list);
  const parts = String(path).split(".");
  if (parts.length > 2 || parts.some((p) => !/^[A-Za-z_$][\w$]*$/.test(p) || p === "constructor" || p === "prototype" || p.startsWith("__"))) {
    throw new Error(t("אין {0} ב-{1}", path, pkg));
  }
  const owner = parts.length === 2 ? mod?.[parts[0]] : mod;
  const fn = owner?.[parts[parts.length - 1]];
  if (typeof fn !== "function") throw new Error(t("אין {0} ב-{1}", path, pkg));
  const r = await fn.apply(owner, Array.isArray(args) ? args : []);
  // Things that can't be sent back (a subscription, a native object) come back as null.
  return toPlain(r) ?? null;
}

/** The real component behind "Native:pkg:Name" in an app's tree. */
export function nativeComponent(pkg, name, list = NATIVE_PACKAGES) {
  try {
    const mod = load(pkg, list);
    const c = name === "default" ? mod?.default ?? mod : mod?.[name];
    return isComponent(name === "default" ? "Default" : name, c) ? c : null;
  } catch (e) {
    return null;
  }
}
