/**
 * Apps as files on the phone, each in its own folder inside בית's
 * folder (see the layout in miniApps.js):
 *   <documents>/apps/<id>/app.json
 *   <documents>/apps/<id>/modules/<name>.<ext>
 * (Older versions kept them in <documents>/miniapps/: moved on first use.)
 * Saving writes each app's folder; loading reads every folder, so files
 * copied in from outside (the Files app on iPhone) are picked up too.
 * Opening a shared file (.salaryapp.json) goes through the document picker.
 * Web has no files: these do nothing there.
 */
import { Platform } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import * as DocumentPicker from "expo-document-picker";
import { unzipSync, strFromU8 } from "fflate";
import { appFileOf, moduleFileName, langFromFileName, cleanModuleName, buildMiniAppFile, miniAppFileName } from "./miniApps.js";
import { t } from "../../shared/i18n";

const native = Platform.OS === "ios" || Platform.OS === "android";
export const MINI_APPS_DIR = native ? `${FileSystem.documentDirectory}apps/` : null;
const OLD_APPS_DIR = native ? `${FileSystem.documentDirectory}miniapps/` : null;

let movingOld = null;
/** Moves the apps from the old "miniapps" folder once; await before touching app files. */
export function appsDirReady() {
  if (!native) return Promise.resolve();
  movingOld =
    movingOld ||
    (async () => {
      try {
        if (!(await FileSystem.getInfoAsync(OLD_APPS_DIR)).exists) return;
        if (!(await FileSystem.getInfoAsync(MINI_APPS_DIR)).exists) {
          await FileSystem.moveAsync({ from: OLD_APPS_DIR, to: MINI_APPS_DIR });
          return;
        }
        // Both exist: move over each app folder the new one doesn't have.
        for (const id of await FileSystem.readDirectoryAsync(OLD_APPS_DIR)) {
          const to = `${MINI_APPS_DIR}${id}`;
          if (!(await FileSystem.getInfoAsync(to)).exists) await FileSystem.moveAsync({ from: `${OLD_APPS_DIR}${id}`, to });
        }
        await FileSystem.deleteAsync(OLD_APPS_DIR, { idempotent: true });
      } catch (e) {
        console.warn("[apps] could not move the old folder", e?.message || e);
      }
    })();
  return movingOld;
}

const ensureDir = async (dir) => {
  const info = await FileSystem.getInfoAsync(dir);
  if (!info.exists) await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
};

const lastWritten = new Map(); // id -> JSON written, so unchanged apps aren't rewritten

async function writeOneApp(app) {
  const dir = `${MINI_APPS_DIR}${app.id}/`;
  await ensureDir(`${dir}modules/`);
  await FileSystem.writeAsStringAsync(`${dir}app.json`, JSON.stringify(appFileOf(app), null, 2));
  const keep = new Set();
  for (const m of app.modules || []) {
    const name = moduleFileName(m);
    keep.add(name);
    await FileSystem.writeAsStringAsync(`${dir}modules/${name}`, m.code || "");
  }
  for (const f of await FileSystem.readDirectoryAsync(`${dir}modules/`)) {
    if (!keep.has(f) && langFromFileName(f)) await FileSystem.deleteAsync(`${dir}modules/${f}`, { idempotent: true });
  }
}

async function readModulesIn(dir) {
  const modules = [];
  let modulesMtime = 0;
  const modDir = await FileSystem.getInfoAsync(`${dir}modules/`);
  if (modDir.exists) {
    for (const f of await FileSystem.readDirectoryAsync(`${dir}modules/`)) {
      const lang = langFromFileName(f);
      if (!lang) continue;
      const fi = await FileSystem.getInfoAsync(`${dir}modules/${f}`);
      if (fi.isDirectory) continue;
      modulesMtime = Math.max(modulesMtime, fi.modificationTime || 0);
      modules.push({ name: cleanModuleName(f), lang, code: await FileSystem.readAsStringAsync(`${dir}modules/${f}`) });
    }
  }
  modules.sort((a, b) => a.name.localeCompare(b.name));
  return { modules, modulesMtime };
}

/** The folder of one app (a file:// path ending in /), or null on web. */
export const appFolderOf = (id) => (native ? `${MINI_APPS_DIR}${id}/` : null);

/**
 * Writes one app's folder now, as it is in the editor (not yet saved), so the
 * terminal sees the same files. The next save writes it again.
 */
export async function writeAppFolder(app) {
  if (!native) return;
  await appsDirReady();
  await writeOneApp(app);
  lastWritten.delete(app.id);
}

/** The modules in one app's folder, as the terminal left them: [{ name, lang, code }]. */
export async function readAppModules(id) {
  if (!native) return null;
  try {
    return (await readModulesIn(appFolderOf(id))).modules;
  } catch {
    return null;
  }
}

/** Writes the apps that changed since the last write, and removes folders of deleted ones. */
export async function writeMiniAppFiles(apps) {
  if (!native) return;
  try {
    await appsDirReady();
    await ensureDir(MINI_APPS_DIR);
    const ids = new Set(apps.map((a) => a.id));
    for (const app of apps) {
      const json = JSON.stringify(app);
      if (lastWritten.get(app.id) === json) continue;
      await writeOneApp(app);
      lastWritten.set(app.id, json);
    }
    for (const f of await FileSystem.readDirectoryAsync(MINI_APPS_DIR)) {
      if (!ids.has(f) && /^m[0-9a-z]+$/.test(f)) {
        await FileSystem.deleteAsync(`${MINI_APPS_DIR}${f}`, { idempotent: true });
        lastWritten.delete(f);
      }
    }
  } catch (e) {
    console.warn("[miniapps] could not save files", e?.message || e);
  }
}

/** Reads every mini app folder: [{ id, file, modules, mtime, modulesMtime }]. */
export async function readMiniAppFiles() {
  if (!native) return [];
  const out = [];
  try {
    await appsDirReady();
    await ensureDir(MINI_APPS_DIR);
    for (const id of await FileSystem.readDirectoryAsync(MINI_APPS_DIR)) {
      const dir = `${MINI_APPS_DIR}${id}/`;
      const info = await FileSystem.getInfoAsync(`${dir}app.json`);
      if (!info.exists) continue;
      let file;
      try {
        file = JSON.parse(await FileSystem.readAsStringAsync(`${dir}app.json`));
      } catch {
        continue;
      }
      const { modules, modulesMtime } = await readModulesIn(dir);
      out.push({ id, file, modules, mtime: info.modificationTime || 0, modulesMtime });
    }
  } catch (e) {
    console.warn("[miniapps] could not read files", e?.message || e);
  }
  return out;
}

/** Shares one mini app as a single file (design + modules, no data). */
export async function shareMiniAppFile(app) {
  const file = buildMiniAppFile(app);
  const name = miniAppFileName(app);
  const json = JSON.stringify(file, null, 2);
  if (Platform.OS === "web") {
    const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  }
  const path = `${FileSystem.cacheDirectory}${name}`;
  await FileSystem.writeAsStringAsync(path, json);
  if (!(await Sharing.isAvailableAsync())) throw new Error(t("אין אפשרות לשתף במכשיר הזה"));
  await Sharing.shareAsync(path, { mimeType: "application/json", UTI: "public.json", dialogTitle: t("שיתוף האפליקציה") });
  return true;
}

/** Lets the user pick files. Resolves with [{ name, text }], or [] if canceled. */
export async function pickTextFiles() {
  const result = await DocumentPicker.getDocumentAsync({
    type: ["application/json", "public.json", "text/plain", "application/zip", "*/*"],
    copyToCacheDirectory: true,
    multiple: true,
  });
  if (result.canceled) return [];
  const assets = result.assets || [result];
  const out = [];
  for (const asset of assets) {
    out.push(await readOutsideFile(asset.uri, asset.name || "", asset.file));
  }
  return out;
}

const TEXT_FILE = /\.(json|jsx|tsx|js|ts|py|lua|txt|md|patch|diff)$/i;
const MAX_FILE = 2 * 1024 * 1024;

const base64ToBytes = (b64) => {
  const bin = globalThis.atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
};

/** The text files inside a .zip: [{ name: path, text }] (folders, Mac extras and big files skipped). */
export function textFilesInZip(bytes) {
  const entries = unzipSync(bytes, {
    filter: (f) => TEXT_FILE.test(f.name) && !/(^|\/)(__MACOSX|\.|node_modules\/)/.test(f.name) && f.originalSize <= MAX_FILE,
  });
  return Object.keys(entries)
    .sort()
    .map((name) => ({ name, text: strFromU8(entries[name]) }));
}

/**
 * Reads a file from outside the app (the picker, or "Open with SalaryApp").
 * A .zip gives { name, zip: true, files: [{ name, text }] }; others { name, text }.
 */
export async function readOutsideFile(uri, name = "", webFile = null) {
  const fileName = name || decodeURIComponent(String(uri).split("?")[0].split("/").pop() || "");
  if (/\.zip$/i.test(fileName)) {
    let bytes;
    if (Platform.OS === "web") {
      const buf = webFile?.arrayBuffer ? await webFile.arrayBuffer() : await (await fetch(uri)).arrayBuffer();
      bytes = new Uint8Array(buf);
    } else {
      bytes = base64ToBytes(await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 }));
    }
    return { name: fileName, zip: true, files: textFilesInZip(bytes) };
  }
  let text;
  if (Platform.OS === "web") text = webFile?.text ? await webFile.text() : await (await fetch(uri)).text();
  else text = await FileSystem.readAsStringAsync(uri);
  return { name: fileName, text };
}

/**
 * Picks package files for an app: .tgz (an npm package) as bytes, and
 * .patch / .diff (fixes for packages) as text. [{ name, bytes } | { name, text }].
 */
export async function pickPackageFiles() {
  const result = await DocumentPicker.getDocumentAsync({ type: "*/*", copyToCacheDirectory: true, multiple: true });
  if (result.canceled) return [];
  const out = [];
  for (const a of result.assets || [result]) {
    const name = a.name || decodeURIComponent(String(a.uri).split("?")[0].split("/").pop() || "");
    if (/\.(tgz|tar\.gz)$/i.test(name)) {
      let bytes;
      if (Platform.OS === "web") bytes = new Uint8Array(a.file?.arrayBuffer ? await a.file.arrayBuffer() : await (await fetch(a.uri)).arrayBuffer());
      else bytes = base64ToBytes(await FileSystem.readAsStringAsync(a.uri, { encoding: FileSystem.EncodingType.Base64 }));
      out.push({ name, bytes });
    } else if (/\.(patch|diff)$/i.test(name)) {
      const text = Platform.OS === "web" ? (a.file?.text ? await a.file.text() : await (await fetch(a.uri)).text()) : await FileSystem.readAsStringAsync(a.uri);
      out.push({ name, text });
    } else out.push({ name, skipped: true });
  }
  return out;
}

/** Picks plugin files (.salaryplugin, or the .zip GitHub gives for one): [{ name, bytes }]. */
export async function pickPluginFiles() {
  const result = await DocumentPicker.getDocumentAsync({ type: "*/*", copyToCacheDirectory: true, multiple: true });
  if (result.canceled) return [];
  const out = [];
  for (const a of result.assets || [result]) {
    const name = a.name || "";
    let bytes;
    if (Platform.OS === "web") bytes = new Uint8Array(a.file?.arrayBuffer ? await a.file.arrayBuffer() : await (await fetch(a.uri)).arrayBuffer());
    else bytes = base64ToBytes(await FileSystem.readAsStringAsync(a.uri, { encoding: FileSystem.EncodingType.Base64 }));
    out.push({ name, bytes });
  }
  return out;
}

/** Deletes the app's whole folder: app.json, code, database and pictures. */
export async function deleteMiniAppFolder(id) {
  if (!native || typeof id !== "string" || !/^[\w-]+$/.test(id)) return;
  lastWritten.delete(id);
  await appsDirReady();
  await FileSystem.deleteAsync(`${MINI_APPS_DIR}${id}`, { idempotent: true });
}

/** Copies a picked photo into the mini app's folder, so it stays. Returns its uri. */
export async function keepImage(appId, uri) {
  if (!native || !uri) return uri;
  const dir = `${MINI_APPS_DIR}${appId}/images/`;
  await ensureDir(dir);
  const ext = (uri.split("?")[0].split(".").pop() || "jpg").slice(0, 5);
  const to = `${dir}${Date.now().toString(36)}.${ext}`;
  await FileSystem.copyAsync({ from: uri, to });
  return to;
}
