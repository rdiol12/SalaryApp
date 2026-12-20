/**
 * Widget entries that built-in apps (salary) hand to בית, which puts them
 * into the "אפליקציות בית" widget's feed with the user's own apps
 * (src/bayit/hooks/useAppWidgets.js). A built-in app calls
 * setBuiltInWidget(id, entry) whenever its widget changes.
 */
const entries = {};
const listeners = new Set();

export function setBuiltInWidget(id, entry) {
  const before = JSON.stringify(entries[id] ?? null);
  if (entry) entries[id] = entry;
  else delete entries[id];
  if (before === JSON.stringify(entry ?? null)) return;
  listeners.forEach((fn) => fn());
}

export const builtInWidgets = () => Object.values(entries);

export function onBuiltInWidgets(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
