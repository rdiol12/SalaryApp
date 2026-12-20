/**
 * "Push" with no server of our own: an app asks בית to look at an address
 * on the internet now and then (api.notifications.watch), and when what it
 * finds there changes, בית shows the app's own notification.
 *
 * The phone wakes בית in the background for this (the same background task
 * as the "background" scripts: iOS decides when, at least 15 minutes apart).
 * בית does the looking itself, without starting the app, so it works when
 * the app (and בית) are closed. Only for apps the user allowed both the
 * internet and notifications. בית itself still talks to no server.
 *
 *   api.notifications.watch({
 *     id: "price",
 *     url: "https://api.example.com/price.json",
 *     field: "data.price",          // a value in the JSON (or the whole page)
 *     every: 30,                    // minutes, at least 15
 *     title: "המחיר השתנה",
 *     body: "עכשיו {{value}}",      // {{value}}, {{old}}
 *   })
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { t } from "../../shared/i18n";

const KEY = "app_watches";
export const MAX_WATCHES = 10;
export const MIN_EVERY = 15;
const FETCH_MS = 15000;
const MAX_TEXT = 512 * 1024;

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const short = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** A watch, checked. Throws on a bad address or id. Pure. */
export function cleanWatch(o) {
  if (!isObject(o)) throw new Error(t("חסר מה לבדוק"));
  const id = String(o.id ?? "").trim();
  if (!/^[\w\-.]{1,40}$/.test(id)) throw new Error(t("מזהה לא תקין: {0}", id.slice(0, 40)));
  const url = String(o.url || "");
  if (!/^https?:\/\/[^\s]+$/i.test(url)) throw new Error(t("כתובת לא תקינה: {0}", url.slice(0, 80)));
  const every = Math.min(Math.max(Math.round(Number(o.every) || 60), MIN_EVERY), 24 * 60);
  const field = o.field == null ? "" : short(o.field, 120);
  return {
    id,
    url,
    every,
    field,
    title: short(o.title, 60) || t("משהו השתנה"),
    body: short(o.body, 160) || "{{value}}",
  };
}

/** A value inside JSON by a path like "data.items.0.price". Pure. */
export function valueAt(json, path) {
  if (!path) return json;
  let v = json;
  for (const part of String(path).split(".")) {
    if (v == null) return undefined;
    v = v[/^\d+$/.test(part) ? Number(part) : part];
  }
  return v;
}

/** A short fingerprint of a text (to notice a change without keeping the page). Pure. */
export function fingerprint(text) {
  let h = 5381;
  const s = String(text);
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return `#${(h >>> 0).toString(36)}:${s.length}`;
}

/** What one look found: { value, shown } where shown is what {{value}} becomes. Pure. */
export function readWatch(watch, text) {
  if (!watch.field) return { value: fingerprint(text), shown: short(text, 80) };
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    return { value: fingerprint(text), shown: short(text, 80) };
  }
  const v = valueAt(json, watch.field);
  const shown = typeof v === "object" ? short(JSON.stringify(v), 80) : short(v, 80);
  return { value: JSON.stringify(v ?? null), shown };
}

/**
 * The next state of a watch after a look, and the notification to show (or
 * null). The first look only remembers. Pure.
 */
export function stepWatch(watch, text, now = Date.now()) {
  const { value, shown } = readWatch(watch, text);
  const next = { ...watch, last: value, lastShown: shown, lastAt: now };
  if (watch.last === undefined || watch.last === value) return { next, notify: null };
  const fill = (s) => s.replace(/\{\{\s*value\s*\}\}/g, shown).replace(/\{\{\s*old\s*\}\}/g, watch.lastShown ?? "");
  return { next, notify: { title: fill(watch.title), body: fill(watch.body) } };
}

/** True when a watch should be looked at now. Pure. */
export const isDue = (watch, now = Date.now()) => watch.lastAt == null || now - watch.lastAt >= watch.every * 60 * 1000 - 60 * 1000;

async function readAll() {
  try {
    const all = JSON.parse((await AsyncStorage.getItem(KEY)) || "{}");
    return isObject(all) ? all : {};
  } catch {
    return {};
  }
}
const writeAll = (all) => AsyncStorage.setItem(KEY, JSON.stringify(all));

/** True when some app has a watch (so the background task is wanted). */
export async function hasWatches() {
  const all = await readAll();
  return Object.values(all).some((x) => Array.isArray(x?.list) && x.list.length);
}

/** Forgets every watch of an app (when it is deleted, or its permissions are taken back). */
export async function removeAppWatches(appId) {
  const all = await readAll();
  if (!all[appId]) return;
  delete all[appId];
  await writeAll(all);
}

/**
 * Looks at every watch that is due and shows the notifications. Runs in the
 * background task (scripts/background.js); safe to call any time.
 */
export async function runWatches(now = Date.now(), fetchImpl = typeof fetch === "function" ? fetch : null) {
  if (!fetchImpl) return 0;
  const all = await readAll();
  let shown = 0;
  for (const [appId, entry] of Object.entries(all)) {
    const app = entry?.app;
    if (!app || !Array.isArray(entry.list)) continue;
    for (let i = 0; i < entry.list.length; i++) {
      const w = entry.list[i];
      if (!isDue(w, now)) continue;
      let text;
      try {
        const ctrl = typeof AbortController === "function" ? new AbortController() : null;
        const timer = setTimeout(() => ctrl?.abort(), FETCH_MS);
        const res = await fetchImpl(w.url, { signal: ctrl?.signal, headers: { "Cache-Control": "no-cache" } });
        clearTimeout(timer);
        if (!res.ok) continue;
        text = (await res.text()).slice(0, MAX_TEXT);
      } catch {
        continue;
      }
      const { next, notify } = stepWatch(w, text, now);
      entry.list[i] = next;
      if (notify) {
        try {
          const { scheduleAppNotification } = require("./appNotifications.js");
          await scheduleAppNotification({ ...app, id: appId, permissions: { notifications: true } }, { ...notify, data: { watch: w.id } }, null);
          shown += 1;
        } catch {}
      }
    }
  }
  // Looking took a while: an app may have added or removed watches since.
  // Keep those changes and only bring in what was seen.
  const fresh = await readAll();
  for (const [appId, entry] of Object.entries(fresh)) {
    const seen = all[appId]?.list || [];
    if (!Array.isArray(entry?.list)) continue;
    entry.list = entry.list.map((w) => {
      const s = seen.find((x) => x.id === w.id && x.url === w.url && x.field === w.field);
      return s && (s.lastAt ?? -1) > (w.lastAt ?? -1) ? { ...w, last: s.last, lastShown: s.lastShown, lastAt: s.lastAt } : w;
    });
  }
  await writeAll(fresh);
  return shown;
}

/**
 * api.notifications.watch / unwatch / watches, from an app.
 * ctx: { thisApp, allowInternet, notifyApp } (see appRequests.js).
 */
export async function watchRequest(args, ctx) {
  const app = ctx.thisApp?.();
  if (!app?.id) throw new Error(t("רק אפליקציה שמורה יכולה לעשות את זה"));
  const op = String(args.op || "list");
  const all = await readAll();
  const entry = all[app.id] || { app: null, list: [] };
  if (op === "list") return entry.list.map(({ id, url, every, field, lastShown, lastAt }) => ({ id, url, every, field, value: lastShown ?? null, at: lastAt ?? null }));
  if (op === "remove") {
    const id = args.id == null ? null : String(args.id);
    entry.list = id == null ? [] : entry.list.filter((w) => w.id !== id);
  } else if (op === "add") {
    const w = cleanWatch(args.watch);
    if (!(await ctx.allowInternet?.())) throw new Error(t("לאפליקציה הזו אין גישה לאינטרנט"));
    const allowed = ctx.notifyApp ? await ctx.notifyApp() : null;
    if (!allowed) throw new Error(t("לא ניתנה הרשאה"));
    const old = entry.list.find((x) => x.id === w.id);
    entry.list = entry.list.filter((x) => x.id !== w.id);
    if (entry.list.length >= MAX_WATCHES) throw new Error(t("יותר מדי בדיקות לאפליקציה אחת ({0})", MAX_WATCHES));
    // Same address and value: keep what was seen, so it doesn't start over.
    entry.list.push(old && old.url === w.url && old.field === w.field ? { ...w, last: old.last, lastShown: old.lastShown, lastAt: old.lastAt } : w);
    entry.app = { name: allowed.name || app.name, emoji: allowed.emoji || app.emoji || "", color: allowed.color || app.color || "" };
  } else {
    throw new Error(t("פעולה לא מוכרת: {0}", op));
  }
  if (entry.list.length) all[app.id] = entry;
  else delete all[app.id];
  await writeAll(all);
  const { syncBackgroundTask } = require("./scripts/background.js");
  syncBackgroundTask(entry.list.length > 0 || (await hasWatches()), "watches");
  return true;
}
