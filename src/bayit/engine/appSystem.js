/**
 * The phone's own places for the apps inside בית, so each one behaves more
 * like an app that was installed by itself. All offline.
 *
 *  - Search and long-press: every app is listed in iPhone search
 *    (Spotlight) and in Siri / Shortcuts ("פתח את מים בבית"), and the
 *    apps opened last are on the long-press menu of בית's icon
 *    (on Android: the icon's long-press menu and the launcher's search).
 *  - Actions: an app can name things it does (api.actions.set). Each one is
 *    a Siri / Shortcuts action and opens the app with that action.
 *  - Badge: an app sets a number (api.badge.set). It shows on its tile in
 *    בית and on its quick action, and בית's icon shows the sum.
 *  - Live Activity: an app can show a timer, a value or a progress bar on
 *    the lock screen and in the Dynamic Island (Android: an ongoing
 *    notification, a status bar chip on Android 16). api.liveActivity.*
 *  - Share menu: בית is in the phone's share menu. An app that accepts
 *    shared things (api.share.accept or "receives" in app.json) is offered
 *    after "בית" is picked, and reads them with api.share.received().
 *
 * The checks below are pure, for tests. The phone side is in
 * shared/widgetBridge.js (modules/salary-widget).
 */
import { t } from "../../shared/i18n";

export const SHARE_KINDS = ["text", "url", "image", "file"];
export const MAX_ACTIONS = 10;
export const MAX_QUICK_APPS = 4;
export const WIDGET_SLOTS = 16;
const HEX = /^#[0-9a-f]{6}$/i;

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const short = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const appLink = (id, action) =>
  `salarypro://app?id=${encodeURIComponent(id)}${action ? `&action=${encodeURIComponent(action)}` : ""}`;

/** An action's id: letters, digits, - _ . (like a widget button's action). */
export const cleanActionId = (v) => {
  const s = String(v ?? "").trim();
  return /^[\w\-.]{1,40}$/.test(s) ? s : "";
};

/** [{ id, title }] for Siri / Shortcuts. Bad entries dropped, ids unique. */
export function cleanActions(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const a of list) {
    if (!isObject(a)) continue;
    const id = cleanActionId(a.id);
    const title = short(a.title, 60);
    if (!id || !title || out.some((x) => x.id === id)) continue;
    out.push({ id, title });
    if (out.length >= MAX_ACTIONS) break;
  }
  return out;
}

/** What an app accepts from the share menu: some of SHARE_KINDS. */
export function cleanReceives(list) {
  if (list === true) return SHARE_KINDS.slice();
  if (!Array.isArray(list)) return [];
  return SHARE_KINDS.filter((k) => list.includes(k));
}

/** A badge number: a whole number 0..9999 (0 = no badge). */
export function cleanBadge(n) {
  const v = Math.floor(Number(n));
  return Number.isFinite(v) && v > 0 ? Math.min(v, 9999) : 0;
}

const isoOrNull = (v) => {
  if (v == null || v === "") return null;
  const d = typeof v === "number" ? new Date(v) : new Date(String(v));
  return Number.isFinite(d.getTime()) ? d.toISOString() : null;
};

/**
 * What a Live Activity shows, checked:
 *   { title, subtitle, value, progress 0..1, timer: { start } | { end },
 *     button: { label, action }, color }
 * A timer counts up from start or down to end; the phone draws it, so
 * nothing has to run in the meantime. Throws when there is nothing to show.
 */
export function cleanActivity(o) {
  if (!isObject(o)) throw new Error(t("חסר מה להציג"));
  const out = { title: short(o.title, 60) };
  const subtitle = short(o.subtitle, 80);
  if (subtitle) out.subtitle = subtitle;
  const value = short(o.value, 24);
  if (value) out.value = value;
  if (o.progress != null && Number.isFinite(Number(o.progress))) out.progress = Math.min(Math.max(Number(o.progress), 0), 1);
  const timer = isObject(o.timer) ? o.timer : null;
  const start = timer ? isoOrNull(timer.start) : null;
  const end = timer ? isoOrNull(timer.end) : null;
  if (end) out.timerEnd = end;
  else if (start) out.timerStart = start;
  if (isObject(o.button)) {
    const label = short(o.button.label, 20);
    const action = cleanActionId(o.button.action);
    if (label && action) out.button = { label, action };
  }
  if (typeof o.color === "string" && HEX.test(o.color)) out.color = o.color;
  if (!out.title && !out.value && !out.subtitle && out.progress == null && !out.timerStart && !out.timerEnd) {
    throw new Error(t("חסר מה להציג"));
  }
  return out;
}

/**
 * The phone's payload for one app's Live Activity: the app (name, emoji,
 * color, link) and what to show, with the button as a full link.
 */
export function activityPayload(app, activity) {
  return {
    appId: String(app.id),
    name: short(app.name, 40) || "App",
    emoji: short(app.emoji, 8),
    color: (activity.color && HEX.test(activity.color) ? activity.color : null) || (HEX.test(app.color || "") ? app.color : "#3E8ED0"),
    link: appLink(app.id),
    // The app's own icon color: color above is the activity's tint.
    iconColor: HEX.test(app.color || "") ? app.color : "#3E8ED0",
    title: activity.title || "",
    subtitle: activity.subtitle || null,
    value: activity.value || null,
    progress: activity.progress ?? null,
    timerStart: activity.timerStart || null,
    timerEnd: activity.timerEnd || null,
    buttonLabel: activity.button?.label || null,
    buttonLink: activity.button ? appLink(app.id, activity.button.action) : null,
  };
}

/**
 * Every app, as the phone lists it (Spotlight, Siri, Shortcuts, share menu).
 * extra: built-in apps first ({ id, name, emoji, color }).
 */
export function appIndex(apps = [], extra = []) {
  const out = [];
  for (const a of [...extra, ...apps]) {
    if (!isObject(a) || !a.id || out.some((x) => x.id === a.id)) continue;
    out.push({
      id: String(a.id),
      name: short(a.name, 40) || "App",
      emoji: short(a.emoji, 8),
      color: HEX.test(a.color || "") ? a.color : "#3E8ED0",
      link: appLink(a.id),
      actions: cleanActions(a.actions).map((x) => ({ ...x, link: appLink(a.id, x.id) })),
      receives: cleanReceives(a.receives),
      badge: cleanBadge(a.badge),
    });
  }
  return out.slice(0, 200);
}

/** בית's icon badge: the sum of every app's badge. */
export const badgeTotal = (index) => (index || []).reduce((s, a) => s + cleanBadge(a.badge), 0);

/** Ids opened last, newest first, without repeats (at most 12). */
export function noteOpened(recent, id) {
  if (!id) return Array.isArray(recent) ? recent : [];
  return [String(id), ...(Array.isArray(recent) ? recent : []).filter((x) => x !== id)].slice(0, 12);
}

/**
 * Long-press menu of בית's icon: the apps opened last (and still there),
 * after `taken` slots that other menu items already use.
 */
export function appQuickActions(index, recent, taken = 0, max = MAX_QUICK_APPS) {
  const room = Math.max(0, max - taken);
  const byId = new Map((index || []).map((a) => [a.id, a]));
  const ids = (recent || []).filter((id) => byId.has(id));
  for (const a of index || []) if (!ids.includes(a.id)) ids.push(a.id);
  return ids.slice(0, room).map((id) => {
    const a = byId.get(id);
    return {
      id: `app:${a.id}`,
      title: [a.emoji, a.name].filter(Boolean).join(" "),
      subtitle: a.badge ? t("{0} חדשים", a.badge) : null,
      icon: "symbol:square.grid.2x2",
      params: { appId: a.id },
    };
  });
}

/** The app a long-press menu item opens, or null. */
export const appIdOfQuickAction = (action) => {
  const id = action?.params?.appId;
  return typeof id === "string" && id ? id : null;
};

/** The kind of one shared item: "url", "image", "text" or "file". */
export function shareKindOf(item) {
  if (!isObject(item)) return "file";
  if (item.kind && SHARE_KINDS.includes(item.kind)) return item.kind;
  if (item.url) return "url";
  if (/^image\//i.test(item.mime || "")) return "image";
  if (item.text != null && !item.file) return "text";
  return "file";
}

/**
 * The apps that take this share. A file is also offered to apps that take
 * images when it is a picture, and a link to apps that take text.
 */
export function appsForShare(index, items) {
  const kinds = new Set((items || []).map(shareKindOf));
  if (!kinds.size) return [];
  return (index || []).filter((a) => {
    const r = new Set(a.receives || []);
    for (const k of kinds) {
      if (r.has(k)) continue;
      if (k === "url" && r.has("text")) continue;
      if (k === "image" && r.has("file")) continue;
      return false;
    }
    return true;
  });
}

/**
 * Shared items as an app reads them: [{ kind, text?, url?, uri?, name?, mime?, size? }].
 * Files keep only their place on the phone (uri), so big files cost nothing.
 */
export function cleanSharedItems(items) {
  if (!Array.isArray(items)) return [];
  return items.slice(0, 20).filter(isObject).map((i) => {
    const kind = shareKindOf(i);
    const out = { kind };
    if (i.text != null) out.text = String(i.text).slice(0, 100000);
    if (i.url) out.url = String(i.url).slice(0, 4000);
    if (i.file) out.uri = String(i.file);
    if (i.name) out.name = short(i.name, 120);
    if (i.mime) out.mime = short(i.mime, 80);
    if (Number.isFinite(Number(i.size))) out.size = Number(i.size);
    return out;
  });
}

/** A share's id from salarypro://share?id=..., or null. */
/**
 * The app chosen inside the share sheet (share.app, iPhone), when every
 * share names the same one and it still takes them. Pure.
 */
export function pickedShareApp(shares, takers) {
  const ids = new Set((shares || []).map((x) => (isObject(x) && typeof x.app === "string" ? x.app : "")));
  if (ids.size !== 1) return null;
  const [id] = ids;
  return id && (takers || []).some((a) => a.id === id) ? id : null;
}

export function shareIdFromUrl(url) {
  if (typeof url !== "string") return null;
  const m = url.match(/^[a-z][a-z0-9+.-]*:\/\/+share\/?(?:\?(.*))?$/i);
  if (!m) return null;
  const pair = (m[1] || "").split("&").find((p) => p.startsWith("id="));
  return pair ? decodeURIComponent(pair.slice(3)) || "latest" : "latest";
}

/**
 * Home screen widget slots (iPhone): each app with a widget keeps the same
 * slot, so its own entry in the widget list stays its own. prev: { appId: slot }.
 */
export function assignSlots(prev, ids, max = WIDGET_SLOTS) {
  const out = {};
  const used = new Set();
  for (const id of ids) {
    const s = prev?.[id];
    if (Number.isInteger(s) && s >= 1 && s <= max && !used.has(s)) {
      out[id] = s;
      used.add(s);
    }
  }
  for (const id of ids) {
    if (out[id]) continue;
    let s = 1;
    while (used.has(s) && s <= max) s += 1;
    if (s > max) break;
    out[id] = s;
    used.add(s);
  }
  return out;
}

// ---- requests from an app (see appRequests.js) ----

const needApp = (ctx) => {
  const app = ctx.thisApp?.();
  if (!app?.id) throw new Error(t("רק אפליקציה שמורה יכולה לעשות את זה"));
  return app;
};

/** api.badge.set(n) / get() */
async function badge(args, ctx) {
  const app = needApp(ctx);
  if (String(args.op) === "get") return cleanBadge(app.badge);
  const n = cleanBadge(args.value);
  ctx.updateApp?.({ badge: n });
  return n;
}

/** api.actions.set([{ id, title }]) / get() / launched() */
async function actions(args, ctx) {
  const app = needApp(ctx);
  const op = String(args.op || "get");
  if (op === "get") return cleanActions(app.actions);
  if (op === "set") {
    const list = cleanActions(args.list);
    ctx.updateApp?.({ actions: list });
    return list;
  }
  throw new Error(t("פעולה לא מוכרת: {0}", op));
}

/** api.liveActivity.start(o) / update(o) / end() / supported() */
async function liveActivity(args, ctx) {
  const app = needApp(ctx);
  const bridge = require("../../shared/widgetBridge.js");
  const op = String(args.op || "start");
  if (op === "supported") return bridge.canShowAppActivity();
  if (op === "end") {
    bridge.setAppActivity(app.id, null);
    return true;
  }
  if (!bridge.canShowAppActivity()) throw new Error(t("צריך גרסה חדשה של בית בשביל זה"));
  const activity = cleanActivity(args.activity);
  // Shown like a notification, so it needs the same permission (asked once).
  const allowed = ctx.notifyApp ? await ctx.notifyApp() : app;
  if (!allowed) throw new Error(t("לא ניתנה הרשאה"));
  const ok = bridge.setAppActivity(app.id, activityPayload(app, activity));
  if (!ok) throw new Error(t("הפעילות החיה כבויה בטלפון (הגדרות ← בית)"));
  return true;
}

/** api.share.accept(kinds) / received() */
async function share(args, ctx) {
  const app = needApp(ctx);
  const op = String(args.op || "received");
  if (op === "accept") {
    const list = cleanReceives(args.kinds);
    ctx.updateApp?.({ receives: list });
    return list;
  }
  if (op === "received") {
    const { takeShareFor } = require("./shareInbox.js");
    return takeShareFor(app.id);
  }
  throw new Error(t("פעולה לא מוכרת: {0}", op));
}

/** <Map>: its pictures come from the internet, so it asks for the app's permission (once). */
async function map(args, ctx) {
  if (String(args.op) !== "allow") throw new Error(t("פעולה לא מוכרת: {0}", args.op));
  return !!(await ctx.allowInternet?.());
}

/** api.notifications.watch / unwatch / watches (engine/appWatches.js). */
const watch = (args, ctx) => require("./appWatches.js").watchRequest(args, ctx);

export const SYSTEM_KINDS = { badge, actions, liveActivity, share, map, watch };
