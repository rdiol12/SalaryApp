/**
 * Things shared to בית from another app's share menu, waiting for the app
 * the user picked. The phone side (share extension on iPhone, the share
 * target on Android) hands בית the items; בית asks which app gets them,
 * keeps them here for that app, and opens it. The app reads them once with
 * api.share.received().
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { cleanSharedItems } from "./appSystem.js";

const KEY = "share_inbox";
const MAX_PER_APP = 10;

async function readAll() {
  try {
    return JSON.parse((await AsyncStorage.getItem(KEY)) || "{}") || {};
  } catch {
    return {};
  }
}

/** Keeps a share for an app. share: { id, at, items }. */
export async function giveShareTo(appId, share) {
  const all = await readAll();
  const box = Array.isArray(all[appId]) ? all[appId] : [];
  box.push({ id: String(share.id || Date.now()), at: share.at || Date.now(), items: cleanSharedItems(share.items) });
  all[appId] = box.slice(-MAX_PER_APP);
  await AsyncStorage.setItem(KEY, JSON.stringify(all));
}

/**
 * Every share waiting for this app, oldest first, and forgets them:
 * [{ id, at, items: [{ kind, text?, url?, uri?, name?, mime?, size? }] }].
 */
export async function takeShareFor(appId) {
  const all = await readAll();
  const mine = Array.isArray(all[appId]) ? all[appId] : [];
  if (mine.length) {
    delete all[appId];
    await AsyncStorage.setItem(KEY, JSON.stringify(all));
  }
  return mine;
}
