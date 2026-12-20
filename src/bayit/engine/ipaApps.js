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
/** Export, data backup and the hex view need the second version. */
export const ipaExtras = () => !!Native && (Native.version || 0) >= 2;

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
  const list = await loadIpaApps();
  const cur = list.find((a) => a.id === app.id) || app;
  const next = { ...cur, ...fromInfo(app.id, info, { addedAt: cur.addedAt }) };
  await saveIpaApps(list.map((a) => (a.id === app.id ? next : a)));
  return next;
}

export async function removeIpaApp(app) {
  const list = await loadIpaApps();
  await saveIpaApps(list.filter((a) => a.id !== app.id));
  await FileSystem.deleteAsync(absUri(`${ROOT}${app.id}`), { idempotent: true });
  await FileSystem.deleteAsync(absUri(dataRel(app)), { idempotent: true }).catch(() => {});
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

/** Restarts Bayit into the app. backButton: the small "‹ בית" button over it. */
export async function launchApp(app) {
  if (!Native) throw new Error("ipa-unsupported");
  const back = app.backButton !== false;
  const res = ipaExtras() ? await Native.launch(app.id, absPath(app.appPath), back) : await Native.launch(app.id, absPath(app.appPath));
  if (!res?.ok) throw new Error(res?.error || "launch");
}

/** Why the last launch didn't start (once), or null. */
export async function lastLaunchError() {
  if (!Native) return null;
  const res = await Native.lastError();
  return res?.error || null;
}

/** Saves changed fields of one app in the list (e.g. backButton). */
export async function updateIpaApp(id, patch) {
  const list = await loadIpaApps();
  const next = list.map((a) => (a.id === id ? { ...a, ...patch } : a));
  await saveIpaApps(next);
  return next.find((a) => a.id === id);
}

// ---- The app's own data (Documents, settings…: BILaunch gives each app
// Documents/ipa-data/<id> as its home folder).
export const dataRel = (app) => `ipa-data/${app.id}`;
const exportName = (app, ext) => `${ROOT}export/${String(app.name || app.id).replace(/[\\/:*?"<>|]/g, "-")}${ext}`;

export async function dataSize(app) {
  if (!ipaExtras()) return 0;
  const res = await Native.sizeOf(absPath(dataRel(app)));
  return res?.size || 0;
}

/** A .zip of the app's data, to keep or move to another phone. */
export async function backupData(app) {
  const out = exportName(app, " - data.zip");
  const res = await Native.zip(absPath(dataRel(app)), "", absPath(out));
  if (!res?.ok) throw new Error(res?.error || "zip");
  return absUri(out);
}

/** Puts a backup (.zip) back, replacing what the app has now. */
export async function restoreData(app, zipUri) {
  const res = await Native.unzip(plain(zipUri), absPath(dataRel(app)), true);
  if (!res?.ok) throw new Error(res?.error || "unzip");
}

export const resetData = (app) => FileSystem.deleteAsync(absUri(dataRel(app)), { idempotent: true });

/** The app, with the user's edits, as an .ipa file again. */
export async function exportIpa(app) {
  const out = exportName(app, ".ipa");
  const payload = absPath(`${ROOT}${app.id}/Payload`);
  const res = await Native.zip(payload, "Payload/", absPath(out));
  if (!res?.ok) throw new Error(res?.error || "zip");
  return absUri(out);
}

// ---- Details: name, version, id and icon, written into its Info.plist.
export async function readDetails(app) {
  const res = await Native.readPlist(absPath(`${app.appPath}/Info.plist`));
  if (!res?.ok) throw new Error(res?.error || "plist");
  const info = JSON.parse(res.json);
  return {
    name: info.CFBundleDisplayName || info.CFBundleName || "",
    version: info.CFBundleShortVersionString || "",
    build: info.CFBundleVersion || "",
    bundleId: info.CFBundleIdentifier || "",
    info,
    binary: res.binary,
  };
}

export async function saveDetails(app, { name, version, build, bundleId }) {
  const d = await readDetails(app);
  const info = { ...d.info };
  if (name != null) {
    info.CFBundleDisplayName = name;
    info.CFBundleName = name;
  }
  if (version != null) info.CFBundleShortVersionString = version;
  if (build != null) info.CFBundleVersion = build;
  if (bundleId) info.CFBundleIdentifier = bundleId;
  const res = await Native.writePlist(absPath(`${app.appPath}/Info.plist`), JSON.stringify(info), d.binary);
  if (!res?.ok) throw new Error(res?.error || "plist");
}

/**
 * A new icon (base64 picture): replaces the app's icon pictures, and adds
 * BayitIcon.png (listed in Info.plist) for apps whose icon is only in
 * Assets.car, which can't be edited here.
 */
export async function setIcon(app, base64) {
  const d = await readDetails(app);
  const info = { ...d.info };
  const primary = { ...(info.CFBundleIcons?.CFBundlePrimaryIcon || {}) };
  const files = Array.isArray(primary.CFBundleIconFiles) ? [...primary.CFBundleIconFiles] : [];
  if (!files.includes("BayitIcon")) files.unshift("BayitIcon");
  primary.CFBundleIconFiles = files;
  info.CFBundleIcons = { ...(info.CFBundleIcons || {}), CFBundlePrimaryIcon: primary };
  const dir = absUri(app.appPath);
  await FileSystem.writeAsStringAsync(`${dir}/BayitIcon.png`, base64, { encoding: FileSystem.EncodingType.Base64 });
  const names = await FileSystem.readDirectoryAsync(dir);
  for (const n of names) {
    if (/\.png$/i.test(n) && files.some((f) => n.startsWith(f))) {
      await FileSystem.writeAsStringAsync(`${dir}/${n}`, base64, { encoding: FileSystem.EncodingType.Base64 });
    }
  }
  const res = await Native.writePlist(absPath(`${app.appPath}/Info.plist`), JSON.stringify(info), d.binary);
  if (!res?.ok) throw new Error(res?.error || "plist");
}

// ---- Bytes, for the hex view.
export async function readBytes(uri, offset, length) {
  const res = await Native.readBytes(plain(uri), offset, length);
  if (!res?.ok) throw new Error(res?.error || "read");
  const bin = globalThis.atob(res.base64 || "");
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { bytes, size: res.size || 0, offset: res.offset || 0 };
}

export async function writeBytes(uri, offset, bytes) {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  const res = await Native.writeBytes(plain(uri), offset, globalThis.btoa(bin));
  if (!res?.ok) throw new Error(res?.error || "write");
}

/** "48 65 6c" <-> bytes, for one row of the hex view. */
export const toHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(" ");
export function fromHex(text) {
  const parts = String(text || "").trim().split(/\s+/).filter(Boolean);
  const out = [];
  for (const p of parts) {
    if (!/^[0-9a-fA-F]{1,2}$/.test(p)) return null;
    out.push(parseInt(p, 16));
  }
  return out;
}

export const readPlist = (path) => Native.readPlist(path);
export const writePlist = (path, json, binary) => Native.writePlist(path, json, !!binary);

// Optional: Bayit's own signing with the user's .p12 and the check.
export const signingStatus = () => Native?.status?.() ?? Promise.resolve(null);
export const importCertificate = (uri, password) => Native.importCertificate(plain(uri), password);
export const forgetCertificate = () => Native.forgetCertificate();
export const testSigning = () => Native.testLoad();
