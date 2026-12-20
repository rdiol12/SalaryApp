/**
 * Plain helpers around user scripts: what a script sees, how its requests
 * become app actions, and how its result becomes blocks.
 */
import { cleanBlock } from "../layout.js";
import { DATA_FIELDS } from "../fields.js";
import { readPath } from "../paths.js";

export const SCRIPT_TIMEOUT_MS = 2000;

const setPath = (obj, path, value) => {
  const parts = path.split(".");
  let cur = obj;
  parts.slice(0, -1).forEach((p) => {
    cur[p] = cur[p] || {};
    cur = cur[p];
  });
  cur[parts.at(-1)] = value;
};

/**
 * The plain data a script gets as api.data: every live value from
 * DATA_FIELDS, the month's shifts, all of this job's shifts by date, the
 * active job's settings and the list of jobs.
 */
export function buildScriptData(data, { shifts = {}, config = {}, jobs = [] } = {}) {
  const out = {};
  for (const f of DATA_FIELDS) {
    const v = readPath(data, f.path);
    if (v !== undefined) setPath(out, f.path, v);
  }
  out.month = {
    ...(out.month || {}),
    key: readPath(data, "month.key"),
    shifts: readPath(data, "month.shifts") || [],
    byWeek: readPath(data, "month.byWeek") || [],
    byDay: readPath(data, "month.byDay") || [],
  };
  out.month.custom = readPath(data, "month.custom") || {};
  out.year = { ...(out.year || {}), byMonth: readPath(data, "year.byMonth") || [] };
  out.today = { ...(out.today || {}), date: readPath(data, "today.date"), custom: readPath(data, "today.custom") || {} };
  out.shift = { ...(readPath(data, "shift") || {}) };
  out.shifts = shifts;
  out.settings = config;
  out.jobs = jobs.map((j) => ({ id: j.id, name: j.name }));
  return JSON.parse(JSON.stringify(out));
}

/**
 * Turns a script's requests into actions for the app's action runner.
 * All setSetting calls become one setSettings, so none is lost.
 */
export function scriptActionsToRun(actions = []) {
  const out = [];
  let settings = null;
  for (const a of actions) {
    if (!a || typeof a.action !== "string") continue;
    if (a.action === "setSetting") {
      if (typeof a.args?.key !== "string" || !a.args.key) continue;
      settings = settings || {};
      settings[a.args.key] = a.args.value;
      continue;
    }
    out.push({ action: a.action, args: a.args || {} });
  }
  if (settings) out.push({ action: "setSettings", args: { values: settings } });
  return out;
}

const tagIds = (block, prefix) => {
  if (!block) return block;
  return {
    ...block,
    id: `${prefix}`,
    children: Array.isArray(block.children)
      ? block.children.map((c, i) => tagIds(c, `${prefix}.${i}`))
      : undefined,
  };
};

/**
 * What to draw for a script's result:
 *   null / undefined → nothing
 *   a block ({ type, props, children }) or a list of blocks → those blocks
 *   anything else → its text
 * Unknown block types are dropped (see cleanBlock).
 */
export function resultToBlock(result, isKnownType, idPrefix = "script") {
  if (result === null || result === undefined) return null;
  const list = Array.isArray(result) ? result : [result];
  const looksLikeBlocks = list.every((r) => r && typeof r === "object" && typeof r.type === "string");
  if (!looksLikeBlocks) {
    const text = typeof result === "object" ? JSON.stringify(result) : String(result);
    return { id: idPrefix, type: "text", props: { text } };
  }
  const problems = [];
  const children = list
    .map((b, i) => cleanBlock(tagIds(b, `${idPrefix}.${i}`), isKnownType, problems))
    .filter(Boolean);
  // Scripts may not run scripts, or nest whole pages.
  const strip = (b) =>
    b.type === "script" || b.type === "scroll"
      ? null
      : { ...b, children: b.children ? b.children.map(strip).filter(Boolean) : undefined };
  const safe = children.map(strip).filter(Boolean);
  if (!safe.length) return null;
  return safe.length === 1 ? safe[0] : { id: idPrefix, type: "stack", props: { gap: 12 }, children: safe };
}

// More shift changes than this in one run count as a bulk edit.
export const BULK_SHIFT_LIMIT = 3;

/**
 * What a script's actions (after scriptActionsToRun) would change, so a
 * button script can ask first. Pure.
 *   needsConfirm: it deletes shifts, replaces existing ones, or changes
 *                 more than BULK_SHIFT_LIMIT shifts.
 *   changesData:  it saves or deletes shifts or changes settings (an
 *                 automatic backup is taken before those run).
 *   lines:        sentences for the confirm card, as [text, ...values] for t().
 */
export function reviewScriptActions(specs = [], shifts = {}) {
  let added = 0;
  let replaced = 0;
  let deleted = 0;
  const settingKeys = [];
  for (const s of specs) {
    if (s.action === "saveShift") {
      if (shifts[s.args?.date]) replaced += 1;
      else added += 1;
    } else if (s.action === "deleteShift") {
      if (shifts[s.args?.date]) deleted += 1;
    } else if (s.action === "setSettings") {
      settingKeys.push(...Object.keys(s.args?.values || {}));
    }
  }
  // Each line is [text, ...values] for t().
  const lines = [];
  if (deleted) lines.push(deleted === 1 ? ["למחוק משמרת אחת"] : ["למחוק {0} משמרות", deleted]);
  if (replaced) lines.push(replaced === 1 ? ["לשנות משמרת קיימת אחת"] : ["לשנות {0} משמרות קיימות", replaced]);
  if (added) lines.push(added === 1 ? ["להוסיף משמרת אחת"] : ["להוסיף {0} משמרות", added]);
  if (settingKeys.length) lines.push(["לשנות הגדרות: {0}", settingKeys.join(", ")]);
  const shiftChanges = added + replaced + deleted;
  return {
    added,
    replaced,
    deleted,
    settingKeys,
    changesData: shiftChanges > 0 || settingKeys.length > 0 || specs.some((s) => s.action === "deleteShift"),
    needsConfirm: deleted > 0 || replaced > 0 || shiftChanges > BULK_SHIFT_LIMIT,
    lines,
  };
}
