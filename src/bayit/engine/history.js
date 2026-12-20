/**
 * Earlier versions of the user's layout, for undo and "versions" in the
 * editor, and for safe mode's "undo the last change".
 *
 * Kept on the phone only (AsyncStorage "ui_layout_history"), newest first.
 * An entry's layout is null when it was the app's default screens.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { t } from "../../shared/i18n";

export const HISTORY_KEY = "ui_layout_history";
export const MAX_HISTORY = 30;

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Adds the layout that is about to be replaced. Pure. */
export function pushHistory(entries, layout, at = Date.now()) {
  if (entries.length && same(entries[0].layout, layout)) return entries;
  return [{ at, layout: layout ?? null }, ...entries].slice(0, MAX_HISTORY);
}

/** Removes the entry at `index` and everything newer. Pure. */
export const dropThrough = (entries, index) => entries.slice(index + 1);

export function useLayoutHistory() {
  const [entries, setEntries] = useState([]);
  const current = useRef([]);
  const loaded = useRef(false);

  const save = useCallback((next) => {
    current.current = next;
    setEntries(next);
    AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(next)).catch(() => {});
  }, []);

  useEffect(() => {
    AsyncStorage.getItem(HISTORY_KEY)
      .then((raw) => {
        const list = raw ? JSON.parse(raw) : [];
        if (Array.isArray(list)) {
          // Changes made before loading finished come first.
          const merged = [...current.current, ...list].slice(0, MAX_HISTORY);
          current.current = merged;
          setEntries(merged);
        }
      })
      .catch(() => {})
      .finally(() => {
        loaded.current = true;
      });
  }, []);

  const push = useCallback((layout) => save(pushHistory(current.current, layout)), [save]);

  /** Takes entry `index` out (with every newer one) and returns its layout. */
  const take = useCallback(
    (index = 0) => {
      const entry = current.current[index];
      if (!entry) return undefined;
      save(dropThrough(current.current, index));
      return entry.layout;
    },
    [save],
  );

  return { entries, push, take };
}

/** "לפני 5 דקות", "היום 14:05", "12.12 09:30". Pure. */
export function describeWhen(at, now = Date.now()) {
  const diff = Math.max(0, now - at);
  const min = Math.floor(diff / 60000);
  if (min < 1) return t("הרגע");
  if (min < 60) return min === 1 ? t("לפני דקה") : t("לפני {0} דקות", min);
  const d = new Date(at);
  const n = new Date(now);
  const pad = (x) => String(x).padStart(2, "0");
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (d.toDateString() === n.toDateString()) return t("היום {0}", time);
  return `${d.getDate()}.${d.getMonth() + 1} ${time}`;
}

/** A short description of a saved version. Pure. */
export function describeVersion(layout) {
  if (!layout) return t("המסכים הרגילים");
  const tabs = Array.isArray(layout.tabs) ? layout.tabs : [];
  const titles = tabs.map((id) => t(layout.pages?.[id]?.tabLabel || layout.pages?.[id]?.title || id));
  return t("{0} לשוניות: {1}", tabs.length, titles.join(", "));
}
