/**
 * Named actions that blocks (and later, user scripts) can run, such as
 * { action: "openAddShift" } on a button. Every action goes through the
 * app's own handlers, so saving, validation and backups stay in one place.
 *
 * App.js passes the handlers; an action the app did not provide, or one
 * that is not in ACTION_NAMES, is ignored with a warning.
 */

export const ACTION_NAMES = [
  "goToPage", // { page }
  "openAddShift", // { date? } — defaults to today
  "openEditShift", // { date }
  "openSettings", // { section? }
  "openPayslip",
  "openAbout",
  "openMenu",
  "startShift", // { jobId? }
  "endShift",
  "setJob", // { jobId }
  "setMonth", // { date } — any day in the month, "YYYY-MM-DD"
  "backup",
  "openUrl", // { url }
  // Changes to data, used by user scripts (and available to blocks).
  "saveShift", // { date: "YYYY-MM-DD", shift: { type, startTime, endTime, totalHours, ... } }
  "deleteShift", // { date }
  "setSettings", // { values: { key: value, ... } } — the active job's settings
  // Phone features, from the packages the app already has (all offline).
  "haptic", // { style: "light" | "medium" | "heavy" | "selection" | "success" | "warning" | "error" }
  "notify", // { title, body, inSeconds? } — a local notification
  "share", // { text } — the share sheet
  "print", // { html } — print or save as PDF
  "saveFile", // { name, text } — a file, through the share sheet
  "pickImage", // { key } — a photo from the gallery, kept in the mini app's store under key
  // Mini apps.
  "setStore", // { key, value } — the open mini app's store
  "openMiniApp", // { id }
  "closeMiniApp",
];

export function createActionRunner(handlers = {}, { warn = console.warn } = {}) {
  return function runAction(spec, extraArgs) {
    if (!spec) return undefined;
    const name = typeof spec === "string" ? spec : spec.action;
    const args = { ...(typeof spec === "object" ? spec.args : null), ...extraArgs };
    if (!ACTION_NAMES.includes(name)) {
      warn(`[engine] unknown action "${name}"`);
      return undefined;
    }
    const handler = handlers[name];
    if (typeof handler !== "function") {
      warn(`[engine] action "${name}" is not available here`);
      return undefined;
    }
    return handler(args);
  };
}
