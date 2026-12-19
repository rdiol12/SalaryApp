/**
 * Each user-built app's SQLite database, as one file:
 * documentDirectory/miniapps/<id>/data.sqlite (a real SQLite file).
 * On the web it is kept in localStorage.
 *
 * The database itself runs inside the sandbox (sql.js). The app only keeps
 * its bytes: they come in as base64 when they change, and go back when the
 * app opens. A copy of every database is kept here in memory, so backups
 * (which are built at once) include them.
 */
import { Platform } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import { MINI_APPS_DIR } from "./miniAppFiles.js";

const native = Platform.OS === "ios" || Platform.OS === "android";
const WEB_KEY = "miniapp_db_";
const cache = new Map(); // id -> base64, or null when the app has none
let allLoaded = null;

const fileOf = (id) => `${MINI_APPS_DIR}${id}/data.sqlite`;
const safeId = (id) => typeof id === "string" && /^[\w-]+$/.test(id);

async function readOne(id) {
  if (!native) {
    try {
      return globalThis.localStorage?.getItem(WEB_KEY + id) || null;
    } catch (e) {
      return null;
    }
  }
  const info = await FileSystem.getInfoAsync(fileOf(id));
  return info.exists ? FileSystem.readAsStringAsync(fileOf(id), { encoding: FileSystem.EncodingType.Base64 }) : null;
}

/** The app's database as base64, or null when it has none yet. */
export async function loadAppDb(id) {
  if (!safeId(id)) return null;
  if (!cache.has(id)) cache.set(id, await readOne(id));
  return cache.get(id);
}

/** Keeps a new copy of the app's database. */
export async function saveAppDb(id, b64) {
  if (!safeId(id) || typeof b64 !== "string") return;
  cache.set(id, b64);
  if (!native) {
    try {
      globalThis.localStorage?.setItem(WEB_KEY + id, b64);
    } catch (e) {
      console.error("app database not saved", e);
    }
    return;
  }
  await FileSystem.makeDirectoryAsync(`${MINI_APPS_DIR}${id}`, { intermediates: true }).catch(() => {});
  await FileSystem.writeAsStringAsync(fileOf(id), b64, { encoding: FileSystem.EncodingType.Base64 });
}

/** Reads every app's database once (at launch), so backups have them all. */
export function loadAllAppDbs(ids) {
  allLoaded = allLoaded || Promise.all((ids || []).map((id) => loadAppDb(id).catch(() => null)));
  return allLoaded;
}

/** { <id>: base64 } of every database read so far, for a backup. */
export function allAppDbs() {
  const out = {};
  cache.forEach((b64, id) => {
    if (b64) out[id] = b64;
  });
  return out;
}

/** Puts back the databases from a backup. */
export async function restoreAppDbs(map) {
  if (!map || typeof map !== "object") return;
  await Promise.all(Object.entries(map).map(([id, b64]) => saveAppDb(id, b64).catch(() => {})));
}

/** Does this app's code use a database (db or useQuery from salaryapp)? */
export const usesAppDb = (code, modules = []) =>
  [code, ...(modules || []).map((m) => m?.code)].some((c) => typeof c === "string" && /\b(useQuery|db)\b/.test(c) && /salaryapp/.test(c));
