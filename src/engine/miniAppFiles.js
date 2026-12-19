/**
 * Mini apps as files on the phone (see the layout in miniApps.js):
 *   <documents>/miniapps/<id>/app.json
 *   <documents>/miniapps/<id>/modules/<name>.<ext>
 * Saving writes each app's folder; loading reads every folder, so files
 * copied in from outside (the Files app on iPhone) are picked up too.
 * Opening a shared file (.salaryapp.json) goes through the document picker.
 * Web has no files: these do nothing there.
 */
import { Platform } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import * as DocumentPicker from "expo-document-picker";
import { appFileOf, moduleFileName, langFromFileName, cleanModuleName, buildMiniAppFile, miniAppFileName } from "./miniApps.js";
import { t } from "../i18n";

const native = Platform.OS === "ios" || Platform.OS === "android";
export const MINI_APPS_DIR = native ? `${FileSystem.documentDirectory}miniapps/` : null;

const ensureDir = async (dir) => {
  const info = await FileSystem.getInfoAsync(dir);
  if (!info.exists) await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
};

const lastWritten = new Map(); // id -> JSON written, so unchanged apps aren't rewritten

/** Writes the apps that changed since the last write, and removes folders of deleted ones. */
export async function writeMiniAppFiles(apps) {
  if (!native) return;
  try {
    await ensureDir(MINI_APPS_DIR);
    const ids = new Set(apps.map((a) => a.id));
    for (const app of apps) {
      const json = JSON.stringify(app);
      if (lastWritten.get(app.id) === json) continue;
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
        if (!keep.has(f)) await FileSystem.deleteAsync(`${dir}modules/${f}`, { idempotent: true });
      }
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
      const modules = [];
      let modulesMtime = 0;
      const modDir = await FileSystem.getInfoAsync(`${dir}modules/`);
      if (modDir.exists) {
        for (const f of await FileSystem.readDirectoryAsync(`${dir}modules/`)) {
          const lang = langFromFileName(f);
          if (!lang) continue;
          const fi = await FileSystem.getInfoAsync(`${dir}modules/${f}`);
          modulesMtime = Math.max(modulesMtime, fi.modificationTime || 0);
          modules.push({ name: cleanModuleName(f), lang, code: await FileSystem.readAsStringAsync(`${dir}modules/${f}`) });
        }
      }
      modules.sort((a, b) => a.name.localeCompare(b.name));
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
    type: ["application/json", "public.json", "text/plain", "*/*"],
    copyToCacheDirectory: true,
    multiple: true,
  });
  if (result.canceled) return [];
  const assets = result.assets || [result];
  const out = [];
  for (const asset of assets) {
    let text;
    if (Platform.OS === "web") text = asset.file?.text ? await asset.file.text() : await (await fetch(asset.uri)).text();
    else text = await FileSystem.readAsStringAsync(asset.uri);
    out.push({ name: asset.name || "", text });
  }
  return out;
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
