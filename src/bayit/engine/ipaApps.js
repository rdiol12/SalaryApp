/**
 * iPhone apps from .ipa files, inside Bayit (iPhone only; modules/bayit-ipa).
 *
 *   importIpa      unpacks an .ipa into Documents/ipa/<id>/ and lists it
 *   appStatus      what the app needs before it runs (see STATUS below)
 *   buildPackage   a copy of Bayit with the native apps' code inside, as an
 *                  .ipa; the user installs it with SwiftIPA, which signs it
 *                  with their own certificate (Bayit never needs it)
 *   launchApp      Bayit restarts straight into the app (three fingers held
 *                  for a second come back)
 * Web/JS apps (Cordova, Capacitor) need none of this: IpaWebRunner shows
 * their web folder.
 *
 * The list lives in Documents/ipa/apps.json, not in the config, so backups
 * stay small. Paths are kept relative to Documents, because iOS may move the
 * app's folder when SwiftIPA installs an update.
 */
import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo-modules-core";
import * as FileSystem from "expo-file-system/legacy";

const Native = Platform.OS === "ios" ? requireOptionalNativeModule("BayitIPA") : null;

/** true when this build can unpack and run .ipa files. */
export const ipaSupported = () => !!Native && (Native.version || 0) >= 1;

const DOCS = () => FileSystem.documentDirectory || "";
const ROOT = "ipa/";
const INDEX = "ipa/apps.json";
export const PACKAGE_FILE = "ipa/Bayit-with-apps.ipa";

/** file:///…/Documents/x -> /…/Documents/x */
export const plain = (uri) => decodeURIComponent(String(uri || "").replace(/^file:\/\//, ""));
export const absUri = (rel) => DOCS() + rel;
export const absPath = (rel) => plain(absUri(rel));

const newId = () => {
  const abc = "abcdefghijkmnpqrstuvwxyz23456789";
  let s = "";
  for (let i = 0; i < 6; i++) s += abc[Math.floor(Math.random() * abc.length)];
  return s;
};

export async function loadIpaApps() {
  try {
    const text = await FileSystem.readAsStringAsync(absUri(INDEX));
    const list = JSON.parse(text);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

async function saveIpaApps(list) {
  await FileSystem.makeDirectoryAsync(absUri(ROOT), { intermediates: true }).catch(() => {});
  await FileSystem.writeAsStringAsync(absUri(INDEX), JSON.stringify(list, null, 2));
}

/** Absolute path -> path relative to Documents (or the path itself). */
function relOf(path) {
  const docs = plain(DOCS());
  return path.startsWith(docs) ? path.slice(docs.length) : path;
}

function fromInfo(id, info, extra = {}) {
  return {
    id,
    name: info.name || "App",
    bundleId: info.bundleId || "",
    version: info.version || "",
    executable: info.executable || "",
    kind: info.kind || "native",
    appPath: relOf(info.appPath),
    icon: info.icon ? relOf(info.icon) : null,
    webEntry: info.webEntry || null,
    codeStamp: info.codeStamp || "",
    encrypted: !!info.encrypted,
    arm64: info.arm64 !== false,
    frameworks: info.frameworks || [],
    extensions: info.extensions || [],
    clashes: info.clashes || [],
    size: info.size || 0,
    ...extra,
  };
}

/** Unpacks one .ipa (a file:// uri from the picker). Resolves with the new app. */
export async function importIpa(uri) {
  if (!Native) throw new Error("ipa-unsupported");
  const id = newId();
  const folder = absPath(`${ROOT}${id}`);
  const info = await Native.unpack(plain(uri), folder);
  if (!info?.ok) throw new Error(info?.error || "unpack");
  const app = fromInfo(id, info, { addedAt: Date.now() });
  const list = await loadIpaApps();
  await saveIpaApps([...list, app]);
  return app;
}

/** Reads the app's files again (after edits) and keeps the list up to date. */
export async function refreshIpaApp(app) {
  if (!Native) return app;
  const info = await Native.info(absPath(app.appPath));
  if (!info?.ok) return app;
  const next = fromInfo(app.id, info, { addedAt: app.addedAt });
  const list = await loadIpaApps();
  await saveIpaApps(list.map((a) => (a.id === app.id ? next : a)));
  return next;
}

export async function removeIpaApp(app) {
  const list = await loadIpaApps();
  await saveIpaApps(list.filter((a) => a.id !== app.id));
  await FileSystem.deleteAsync(absUri(`${ROOT}${app.id}`), { idempotent: true });
  await FileSystem.deleteAsync(absUri(`${ROOT}data/${app.id}`), { idempotent: true }).catch(() => {});
}

/** Which apps' code this installed Bayit carries: { [id]: stamp }. */
export async function installedCode() {
  if (!Native) return {};
  const res = await Native.installed();
  const out = {};
  for (const g of res?.guests || []) if (g.present) out[g.id] = g.stamp || "";
  return out;
}

/**
 * What an app needs:
 *   "web"        runs now, in Bayit's web view
 *   "encrypted"  an App Store copy: needs a decrypted .ipa
 *   "not-arm64"  no iPhone code in it
 *   "ready"      its code is installed in this Bayit
 *   "changed"    its code changed since: install again
 *   "install"    not installed yet
 */
export function appStatus(app, installed) {
  if (app.kind === "web" && app.webEntry) return "web";
  if (app.encrypted) return "encrypted";
  if (!app.arm64) return "not-arm64";
  if (installed[app.id] == null) return "install";
  return installed[app.id] === app.codeStamp ? "ready" : "changed";
}

/** Apps whose code goes into the next package. */
export const nativeApps = (apps) => apps.filter((a) => !(a.kind === "web" && a.webEntry) && !a.encrypted && a.arm64);

/**
 * Builds Documents/ipa/Bayit-with-apps.ipa. Resolves with
 * { uri, size, problems: [{ id, error, file? }] }.
 */
export async function buildPackage(apps, { extensions = true } = {}) {
  if (!Native) throw new Error("ipa-unsupported");
  const guests = nativeApps(apps).map((a) => ({ id: a.id, appPath: absPath(a.appPath) }));
  const res = await Native.repack(guests, { out: absPath(PACKAGE_FILE), extensions });
  if (!res?.ok) throw new Error(res?.error || "repack");
  return { uri: absUri(PACKAGE_FILE), size: res.size || 0, problems: res.problems || [] };
}

/** Restarts Bayit into the app. */
export async function launchApp(app) {
  if (!Native) throw new Error("ipa-unsupported");
  const res = await Native.launch(app.id, absPath(app.appPath));
  if (!res?.ok) throw new Error(res?.error || "launch");
}

/** Why the last launch didn't start (once), or null. */
export async function lastLaunchError() {
  if (!Native) return null;
  const res = await Native.lastError();
  return res?.error || null;
}

export const readPlist = (path) => Native.readPlist(path);
export const writePlist = (path, json, binary) => Native.writePlist(path, json, !!binary);

// Optional: Bayit's own signing with the user's .p12 and the check.
export const signingStatus = () => Native?.status?.() ?? Promise.resolve(null);
export const importCertificate = (uri, password) => Native.importCertificate(plain(uri), password);
export const forgetCertificate = () => Native.forgetCertificate();
export const testSigning = () => Native.testLoad();
