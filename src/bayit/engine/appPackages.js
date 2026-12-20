/**
 * Where each app's npm packages are kept (see packages.js for the shape):
 * documentDirectory/apps/<id>/packages.json, or localStorage on the web.
 * Deleting the app's folder deletes them too.
 */
import { Platform } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import { MINI_APPS_DIR, appsDirReady } from "./miniAppFiles.js";

const native = Platform.OS === "ios" || Platform.OS === "android";
const WEB_KEY = "miniapp_pkgs_";
const cache = new Map();
const safeId = (id) => typeof id === "string" && /^[\w-]+$/.test(id);
const fileOf = (id) => `${MINI_APPS_DIR}${id}/packages.json`;

/** The app's packages: { name: { version, main, files, deps, user } } ({} when none). */
export async function loadAppPackages(id) {
  if (!safeId(id)) return {};
  if (cache.has(id)) return cache.get(id);
  let text = null;
  try {
    if (!native) text = globalThis.localStorage?.getItem(WEB_KEY + id) || null;
    else if ((await appsDirReady(), await FileSystem.getInfoAsync(fileOf(id))).exists) text = await FileSystem.readAsStringAsync(fileOf(id));
  } catch (e) {
    text = null;
  }
  let pkgs = {};
  try {
    pkgs = text ? JSON.parse(text) || {} : {};
  } catch (e) {}
  cache.set(id, pkgs);
  return pkgs;
}

export async function saveAppPackages(id, pkgs) {
  if (!safeId(id)) return;
  const text = JSON.stringify(pkgs || {});
  cache.set(id, pkgs || {});
  if (!native) {
    if (Object.keys(pkgs || {}).length) globalThis.localStorage?.setItem(WEB_KEY + id, text);
    else globalThis.localStorage?.removeItem(WEB_KEY + id);
    return;
  }
  await appsDirReady();
  await FileSystem.makeDirectoryAsync(`${MINI_APPS_DIR}${id}`, { intermediates: true }).catch(() => {});
  await FileSystem.writeAsStringAsync(fileOf(id), text);
}

/** Forgets them (the app was deleted). The folder itself goes with the app. */
export function forgetAppPackages(id) {
  cache.delete(id);
  if (!native) {
    try {
      globalThis.localStorage?.removeItem(WEB_KEY + id);
    } catch (e) {}
  }
}

/** Short list for the app's page: [{ name, version, user }]. */
export const packageList = (pkgs) =>
  Object.entries(pkgs || {})
    .map(([name, p]) => ({ name, version: p.version, user: !!p.user }))
    .sort((a, b) => (a.user === b.user ? a.name.localeCompare(b.name) : a.user ? -1 : 1));
