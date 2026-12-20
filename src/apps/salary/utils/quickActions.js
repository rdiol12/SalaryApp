/**
 * Safe wrapper around expo-quick-actions. The native module only exists in a
 * build made after it was added; in an older build (or web/tests) every call
 * here does nothing instead of crashing the app.
 */
let QA = null;
try {
  // eslint-disable-next-line global-require
  QA = require("expo-quick-actions");
} catch (e) {
  QA = null;
}

export const initialQuickAction = () => {
  try {
    return (QA && QA.initial) || null;
  } catch (e) {
    return null;
  }
};

// The menu has groups: the shift's actions first, then the apps opened last
// (bayit/hooks/useAppSystem.js). Each group sets its own items.
const groups = { shift: [], apps: [] };
const ORDER = ["shift", "apps"];
const MAX_ITEMS = 4;
let lastSent = "";

/** How many menu places a group may still use (the shift's go first). */
export const quickActionRoom = (group) => {
  const before = ORDER.slice(0, ORDER.indexOf(group)).reduce((n, g) => n + groups[g].length, 0);
  return Math.max(0, MAX_ITEMS - before);
};

export const setQuickActionItems = async (items, group = "shift") => {
  groups[group] = Array.isArray(items) ? items : [];
  const all = ORDER.flatMap((g) => groups[g]).slice(0, MAX_ITEMS);
  const key = JSON.stringify(all);
  if (key === lastSent) return;
  lastSent = key;
  try {
    if (QA && QA.setItems) await QA.setItems(all);
  } catch (e) {
    // not supported on this device/build
  }
};

export const addQuickActionListener = (listener) => {
  try {
    if (QA && QA.addListener) return QA.addListener(listener);
  } catch (e) {
    // ignore
  }
  return { remove: () => {} };
};
