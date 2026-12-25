/**
 * Home screen widgets for every app in בית.
 *
 * An app describes its widget once, as plain data (app.widget): what to show
 * on a small, medium and large widget and on the lock screen. Text can hold
 * {{name}} slots filled from the app's own store, so when the app's data
 * changes, בית redraws its widget by itself, without running the app.
 * An app can also set or change its widget from its code
 * (api.widget.set / clear / get), which saves it in the same place.
 *
 * בית collects the widgets of all its apps into one feed and hands it to the
 * phone (widgetBridge.setAppWidgets). The phone's "אפליקציות בית" widget
 * lists every app in the feed, so a new app with a widget shows up in the
 * widget's settings on its own. Everything here is pure, for tests.
 *
 * A widget, as an app writes it:
 *   {
 *     color: "#34C759",            // the app's accent (default: its color)
 *     items: [ ... ],              // for every size, or per size:
 *     small: [ ... ], medium: [ ... ], large: [ ... ],
 *     lock: { label, value, progress },   // lock screen (iPhone)
 *   }
 * Items:
 *   { type: "title", text }                    small title with the app's icon
 *   { type: "icon" }                           the app's icon, big
 *   { type: "value", text, color }             one big number or word
 *   { type: "text", text, color, muted }       a line of text
 *   { type: "stats", items: [{ label, value }] }   up to 3 side by side
 *   { type: "list", items: [{ label, value }] }    up to 6 lines
 *   { type: "progress", value, label }         a bar, value 0..1 (or {{slot}})
 *   { type: "button", text, action }           opens the app with that action
 *   { type: "spacer" }
 */
import { t } from "../../shared/i18n";

// Same as miniApps.miniAppLink (not imported: miniApps.js reads widgets from here).
const miniAppLink = (id) => `salarypro://app?id=${encodeURIComponent(id)}`;

export const WIDGET_SIZES = ["small", "medium", "large"];
export const ITEM_TYPES = ["title", "icon", "value", "text", "stats", "list", "progress", "button", "spacer"];
export const MAX_ITEMS = { small: 5, medium: 7, large: 12 };
const MAX_TEXT = 60;
const MAX_ROWS = { stats: 3, list: 6 };
const MAX_APPS = 40;
const HEX = /^#[0-9a-f]{6}$/i;

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const short = (v, max = MAX_TEXT) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const color = (v) => (typeof v === "string" && HEX.test(v) ? v : undefined);
const actionName = (v) => {
  const s = String(v ?? "").trim();
  return /^[\w\-.]{1,40}$/.test(s) ? s : "";
};

/** One item, checked: unknown types dropped, text cut, rows limited. */
function cleanItem(item) {
  if (!isObject(item) || !ITEM_TYPES.includes(item.type)) return null;
  const out = { type: item.type };
  if (item.type === "spacer" || item.type === "icon") return out;
  if (item.type === "stats" || item.type === "list") {
    const rows = (Array.isArray(item.items) ? item.items : [])
      .filter(isObject)
      .slice(0, MAX_ROWS[item.type])
      .map((r) => ({ label: short(r.label, 30), value: short(r.value, 30) }));
    if (!rows.length) return null;
    out.items = rows;
    return out;
  }
  if (item.type === "progress") {
    out.value = typeof item.value === "number" ? item.value : short(item.value, 40);
    if (item.label != null) out.label = short(item.label);
    if (color(item.color)) out.color = item.color;
    return out;
  }
  out.text = short(item.text);
  if (color(item.color)) out.color = item.color;
  if (item.type === "text" && item.muted === true) out.muted = true;
  if (item.type === "button") {
    out.action = actionName(item.action);
    if (!out.text) return null;
  }
  return out;
}

const cleanItems = (list, size) =>
  (Array.isArray(list) ? list : [])
    .map(cleanItem)
    .filter(Boolean)
    .slice(0, MAX_ITEMS[size] || MAX_ITEMS.large);

/**
 * A widget as an app wrote it (app.json or api.widget.set), checked and
 * kept small. Returns null when there is nothing to show.
 */
export function cleanWidget(spec) {
  if (!isObject(spec)) return null;
  const out = {};
  if (color(spec.color)) out.color = spec.color;
  if (color(spec.background)) out.background = spec.background;
  let any = false;
  if (Array.isArray(spec.items)) {
    out.items = cleanItems(spec.items, "large");
    any = any || out.items.length > 0;
  }
  for (const size of WIDGET_SIZES) {
    if (Array.isArray(spec[size])) {
      out[size] = cleanItems(spec[size], size);
      any = any || out[size].length > 0;
    }
  }
  if (isObject(spec.lock)) {
    const lock = { label: short(spec.lock.label, 30), value: short(spec.lock.value, 30) };
    if (spec.lock.progress != null) lock.progress = typeof spec.lock.progress === "number" ? spec.lock.progress : short(spec.lock.progress, 40);
    if (lock.label || lock.value) {
      out.lock = lock;
      any = true;
    }
  }
  return any ? out : null;
}

/** A value from the data by its path ("count", "trip.km"). */
function lookup(data, path) {
  let v = data;
  for (const part of path.split(".")) {
    if (v === null || v === undefined) return undefined;
    v = v[part];
  }
  return v;
}

const asText = (v) => {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return Number.isInteger(v) ? v.toLocaleString("en-US") : (Math.round(v * 100) / 100).toLocaleString("en-US");
  if (typeof v === "boolean") return v ? "✓" : "";
  if (typeof v === "object") return Array.isArray(v) ? String(v.length) : "";
  return String(v);
};

/** "{{count}} כוסות" -> "3 כוסות", filled from the data. Pure. */
export function fillSlots(text, data) {
  return String(text ?? "").replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, path) => asText(lookup(data, path)));
}

/** A progress value: a number, or a {{slot}} / "3/8" style text, as 0..1. */
export function progressOf(value, data) {
  let v = value;
  if (typeof v === "string") {
    const text = fillSlots(v, data).replace(/,/g, "");
    const parts = text.split("/");
    v = parts.length === 2 ? Number(parts[0]) / Number(parts[1]) : Number(text);
  }
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

const linkFor = (appId, action) =>
  action ? `${miniAppLink(appId)}&action=${encodeURIComponent(action)}` : miniAppLink(appId);

/** The items of one size with every slot filled, ready for the phone. */
function resolveItems(items, data, appId) {
  return items.map((it) => {
    if (it.type === "stats" || it.type === "list") {
      return { ...it, items: it.items.map((r) => ({ label: short(fillSlots(r.label, data), 30), value: short(fillSlots(r.value, data), 30) })) };
    }
    if (it.type === "progress") {
      const out = { ...it, value: progressOf(it.value, data) };
      if (it.label != null) out.label = short(fillSlots(it.label, data));
      return out;
    }
    if (it.type === "spacer" || it.type === "icon") return it;
    const out = { ...it, text: short(fillSlots(it.text, data)) };
    if (it.type === "button") {
      out.url = it.url || linkFor(appId, it.action);
      delete out.action;
    }
    return out;
  });
}

/**
 * One app's entry in the feed, or null when it has no widget.
 * app: { id, name, emoji, color, widget }, data: what the {{slots}} read.
 */
export function widgetEntry(app, data = {}) {
  const w = cleanWidget(app?.widget);
  if (!w || !app?.id) return null;
  const sizes = {};
  for (const size of WIDGET_SIZES) {
    const own = w[size] || w.items || [];
    // A size the app didn't fill borrows from the next bigger or smaller one.
    const items = own.length ? own : w.medium || w.small || w.large || [];
    sizes[size] = resolveItems(items.slice(0, MAX_ITEMS[size]), data, app.id);
  }
  const entry = {
    id: String(app.id),
    name: short(app.name, 30) || "App",
    emoji: short(app.emoji, 8),
    color: w.color || color(app.color) || "#3E8ED0",
    iconColor: color(app.color) || "#3E8ED0",
    link: miniAppLink(app.id),
    sizes,
  };
  if (w.background) entry.background = w.background;
  if (w.lock) {
    entry.lock = { label: short(fillSlots(w.lock.label, data), 30), value: short(fillSlots(w.lock.value, data), 30) };
    if (w.lock.progress != null) entry.lock.progress = progressOf(w.lock.progress, data);
  }
  return entry;
}

/**
 * An iPhone app from an .ipa file (engine/ipaApps.js): like basicEntry, with
 * its own icon picture. בית copies the picture where the widget can read it
 * (widgetBridge.setAppIcons, under the same id). Null without an id.
 */
export function ipaWidgetEntry(app) {
  if (!app?.id) return null;
  const id = `ipa-${app.id}`;
  const name = short(app.name, 30) || "App";
  const items = [{ type: "icon" }, { type: "text", text: name }, { type: "text", text: t("נגיעה לפתיחה"), muted: true }];
  const entry = {
    id,
    name,
    emoji: "",
    color: "#3E8ED0",
    iconColor: "#111111",
    link: miniAppLink(id),
    sizes: { small: items, medium: items, large: items },
    basic: true,
  };
  if (app.icon) entry.icon = id;
  return entry;
}

/**
 * The widget of an app that didn't make one: its icon and name, and a tap
 * opens it. So every app shows itself in the phone's widget list, like an
 * app installed by itself. Null when the app has no id.
 */
export function basicEntry(app) {
  if (!app?.id) return null;
  const name = short(app.name, 30) || "App";
  const emoji = short(app.emoji, 8);
  const items = [
    { type: "icon" },
    { type: "text", text: name },
    { type: "text", text: t("נגיעה לפתיחה"), muted: true },
  ];
  return {
    id: String(app.id),
    name,
    emoji,
    color: color(app.color) || "#3E8ED0",
    iconColor: color(app.color) || "#3E8ED0",
    link: miniAppLink(app.id),
    sizes: { small: items, medium: items, large: items },
    basic: true,
  };
}

/**
 * The feed of all widgets: { v: 1, apps: [entry] }. `apps` are the user's
 * apps with their stores in `stores` (by id); `extra` are entries built
 * elsewhere (the salary app's). Built-in ones come first, then the apps
 * with their own widget, then every other app with a basic one
 * (basicEntry), so each app is in the phone's widget list.
 */
export function widgetFeed({ apps = [], stores = {}, extra = [], ipa = [] } = {}) {
  const out = [];
  const has = (id) => out.some((e) => e.id === id);
  for (const e of extra) if (e && e.id) out.push(e);
  const plain = [];
  for (const app of apps) {
    const data = isObject(stores?.[app?.id]) ? stores[app.id] : {};
    const entry = widgetEntry(app, data);
    if (entry) {
      if (!has(entry.id)) out.push(entry);
    } else plain.push(app);
  }
  for (const app of plain) {
    const entry = basicEntry(app);
    if (entry && !has(entry.id)) out.push(entry);
  }
  for (const app of ipa) {
    const entry = ipaWidgetEntry(app);
    if (entry && !has(entry.id)) out.push(entry);
  }
  return { v: 1, apps: out.slice(0, MAX_APPS) };
}

/** The action a widget button asked for in its link (salarypro://app?id=..&action=..), or null. */
export function widgetActionFromUrl(url) {
  if (typeof url !== "string") return null;
  const m = url.match(/^[a-z][a-z0-9+.-]*:\/\/+app\/?\?(.*)$/i);
  if (!m) return null;
  for (const pair of m[1].split("&")) {
    const [k, v = ""] = pair.split("=");
    if (k === "action") {
      try {
        return actionName(decodeURIComponent(v)) || null;
      } catch {
        return null;
      }
    }
  }
  return null;
}
