/**
 * Native plugins: compiled Swift (.dylib) and Kotlin (.jar) that SalaryApp
 * loads while it runs (modules/native-plugins), the way LiveContainer runs
 * code: on iPhone the file must be signed with the same certificate as
 * SalaryApp. Apps call them with api.plugin(name, input).
 *
 * A plugin file (<name>.salaryplugin) is a zip:
 *   plugin.json          { name, version, description }
 *   ios/plugin.dylib     arm64, signed
 *   android/plugin.jar   classes.dex with salaryapp.plugin.Plugin
 * The zip GitHub gives for a workflow's artifact (a zip around it) works too.
 * This file is pure: no React Native.
 */
import { unzipSync, strFromU8 } from "fflate";
import { t } from "../../../shared/i18n/index.js";

export const PLUGIN_NAME = /^[a-z0-9][a-z0-9-]{0,40}$/;

export class PluginFileError extends Error {}

/** { manifest, ios, android } (Uint8Arrays or null) from a plugin file's bytes. */
export function readPluginFile(bytes, depth = 0) {
  let files;
  try {
    files = unzipSync(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
  } catch (e) {
    throw new PluginFileError(t("זה לא קובץ תוסף (.salaryplugin)"));
  }
  const names = Object.keys(files).filter((n) => !/(^|\/)(__MACOSX|\.)/.test(n));
  // An artifact downloaded from GitHub: a zip with the .salaryplugin inside.
  const inner = names.find((n) => /\.salaryplugin$/i.test(n));
  if (inner && depth === 0) return readPluginFile(files[inner], 1);
  const pick = (re) => {
    const n = names.find((x) => re.test(x));
    return n ? files[n] : null;
  };
  const mj = pick(/(^|\/)plugin\.json$/);
  if (!mj) throw new PluginFileError(t("בקובץ התוסף אין plugin.json"));
  let manifest;
  try {
    manifest = JSON.parse(strFromU8(mj));
  } catch (e) {
    throw new PluginFileError(t("plugin.json לא נקרא"));
  }
  const name = String(manifest?.name || "").toLowerCase();
  if (!PLUGIN_NAME.test(name)) throw new PluginFileError(t("שם התוסף לא תקין: {0}", String(manifest?.name || "")));
  const ios = pick(/(^|\/)ios\/[^/]+\.dylib$/);
  const android = pick(/(^|\/)android\/[^/]+\.(jar|dex)$/);
  if (!ios && !android) throw new PluginFileError(t("בקובץ התוסף אין קוד מקומפל (ios/*.dylib או android/*.jar)"));
  return {
    manifest: {
      name,
      version: String(manifest.version || "0.0.0").slice(0, 30),
      description: String(manifest.description || "").slice(0, 200),
    },
    ios,
    android,
  };
}

/** Is a Mach-O file arm64 (or a fat file with an arm64 slice)? */
export function isArm64MachO(bytes) {
  if (!bytes || bytes.length < 8) return false;
  const le = (o) => bytes[o] | (bytes[o + 1] << 8) | (bytes[o + 2] << 16) | (bytes[o + 3] << 24);
  const be = (o) => ((bytes[o] << 24) | (bytes[o + 1] << 16) | (bytes[o + 2] << 8) | bytes[o + 3]) >>> 0;
  if (le(0) >>> 0 === 0xfeedfacf) return (le(4) >>> 0) === 0x0100000c;
  if (be(0) === 0xcafebabe) {
    for (let i = 0, n = be(4); i < n && 8 + i * 20 + 4 <= bytes.length; i++) if (be(8 + i * 20) === 0x0100000c) return true;
  }
  return false;
}

/** What the phone can say about loading it: "ok", "unsigned", "otherTeam" or "unknown". */
export function signatureCheck(appTeam, fileSig) {
  if (!fileSig?.signed || !fileSig.teamId) return "unsigned";
  if (!appTeam) return "unknown";
  return appTeam === fileSig.teamId ? "ok" : "otherTeam";
}
