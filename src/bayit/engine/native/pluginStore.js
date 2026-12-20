/**
 * Plugins on the phone: documentDirectory/plugins/<name>/<version>/ with
 * plugin.json and this phone's compiled file (plugin.dylib or plugin.jar).
 * A new version gets a new folder, because a loaded file can't be swapped.
 * Loading and calling go through the native module (modules/native-plugins),
 * which an older build doesn't have: then a clear message comes back.
 */
import { Platform } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import { requireOptionalNativeModule } from "expo-modules-core";
import { readPluginFile, signatureCheck, isArm64MachO, PLUGIN_NAME } from "./plugins.js";
import { t } from "../../../shared/i18n";

const native = Platform.OS === "ios" || Platform.OS === "android";
const Native = native ? requireOptionalNativeModule("NativePlugins") : null;
const DIR = native ? `${FileSystem.documentDirectory}plugins/` : null;
const BIN = Platform.OS === "ios" ? "plugin.dylib" : "plugin.jar";

export const pluginsSupported = () => !!Native;
export const pluginsUnsupportedReason = () =>
  !native ? t("תוספים עובדים רק בטלפון") : t("צריך גרסה חדשה של SalaryApp פעם אחת, עם טוען התוספים");

const b64 = (bytes) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return globalThis.btoa(s);
};

/** Saves a plugin file's bytes; returns its manifest. */
export async function installPluginFile(bytes) {
  if (!native) throw new Error(pluginsUnsupportedReason());
  const p = readPluginFile(bytes);
  const bin = Platform.OS === "ios" ? p.ios : p.android;
  if (!bin) throw new Error(t("בתוסף {0} אין קוד ל-{1}", p.manifest.name, Platform.OS === "ios" ? "iPhone" : "Android"));
  if (Platform.OS === "ios" && !isArm64MachO(bin)) throw new Error(t("הקובץ של {0} לא מקומפל ל-iPhone (arm64)", p.manifest.name));
  const dir = `${DIR}${p.manifest.name}/${p.manifest.version}/`;
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
  await FileSystem.writeAsStringAsync(`${dir}${BIN}`, b64(bin), { encoding: FileSystem.EncodingType.Base64 });
  await FileSystem.writeAsStringAsync(`${dir}plugin.json`, JSON.stringify({ ...p.manifest, installedAt: Date.now() }));
  return p.manifest;
}

/** [{ name, version, description, path }] newest version of each. */
export async function listPlugins() {
  if (!native) return [];
  const out = [];
  const info = await FileSystem.getInfoAsync(DIR);
  if (!info.exists) return out;
  for (const name of await FileSystem.readDirectoryAsync(DIR)) {
    if (!PLUGIN_NAME.test(name)) continue;
    let best = null;
    for (const v of await FileSystem.readDirectoryAsync(`${DIR}${name}/`).catch(() => [])) {
      try {
        const m = JSON.parse(await FileSystem.readAsStringAsync(`${DIR}${name}/${v}/plugin.json`));
        if (!best || (m.installedAt || 0) > (best.installedAt || 0)) best = { ...m, name, path: `${DIR}${name}/${v}/${BIN}` };
      } catch (e) {}
    }
    if (best) out.push(best);
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export async function removePlugin(name) {
  if (!native || !PLUGIN_NAME.test(name)) return;
  await FileSystem.deleteAsync(`${DIR}${name}`, { idempotent: true });
}

/** Can this phone load it? { check, appTeam, fileTeam }. */
export function pluginSignature(path) {
  if (!Native) return { check: "unknown" };
  if (Platform.OS !== "ios") return { check: "ok" };
  const appTeam = Native.appTeamId() || null;
  const sig = Native.fileSignature(path) || {};
  return { check: signatureCheck(appTeam, sig), appTeam, fileTeam: sig.teamId || null };
}

const loadedInfo = {};
/** Loads a plugin (once) and returns its info. */
export async function loadPlugin(name) {
  if (!Native) throw new Error(pluginsUnsupportedReason());
  const p = (await listPlugins()).find((x) => x.name === name);
  if (!p) throw new Error(t("אין תוסף בשם {0}. מוסיפים אותו ב\"האפליקציות שלי\" ← תוספים.", name));
  if (!loadedInfo[p.path]) {
    const sig = pluginSignature(p.path);
    if (sig.check === "unsigned") throw new Error(t("התוסף {0} לא חתום. ב-iPhone הוא צריך להיות חתום באותה תעודה כמו SalaryApp.", name));
    if (sig.check === "otherTeam") throw new Error(t("התוסף {0} חתום בתעודה אחרת ({1}) מ-SalaryApp ({2}), אז iPhone לא יטען אותו.", name, sig.fileTeam, sig.appTeam));
    const r = Native.load(p.path);
    if (!r?.ok) throw new Error(t("התוסף {0} לא נטען: {1}", name, r?.error || "?"));
    let info = null;
    try {
      info = r.info ? JSON.parse(r.info) : null;
    } catch (e) {}
    loadedInfo[p.path] = { path: p.path, info };
  }
  return loadedInfo[p.path];
}

/** Calls a plugin with a plain value and returns its answer. */
export async function callPlugin(name, input) {
  const { path } = await loadPlugin(name);
  const text = await Native.call(path, JSON.stringify(input ?? null));
  try {
    return JSON.parse(text);
  } catch (e) {
    return text;
  }
}
