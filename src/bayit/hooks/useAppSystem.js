import { useEffect, useRef } from "react";
import { AppState, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getMiniApps } from "../engine/miniApps.js";
import { appIndex, appQuickActions, assignSlots, badgeTotal, noteOpened } from "../engine/appSystem.js";
import { widgetFeed } from "../engine/appWidgets.js";
import { setAppIndex, setShortcutBadges } from "../../shared/widgetBridge.js";
import { setQuickActionItems } from "../../apps/salary/utils/quickActions.js";
import { builtInWidgets } from "../../shared/appWidgetEntries.js";
import { SALARY_APP_ID } from "../Launcher.js";
import { t } from "../../shared/i18n";

const RECENT_KEY = "recent_apps";
// "3": four fixed places, only for apps with their own widget.
const SLOTS_KEY = "widget_slots_v3";
const DEBOUNCE_MS = 600;

let recent = [];
let recentLoaded = false;
const listeners = new Set();

/** Remembers that an app was opened, for the long-press menu of בית's icon. */
export function noteAppOpened(id) {
  recent = noteOpened(recent, id);
  AsyncStorage.setItem(RECENT_KEY, JSON.stringify(recent)).catch(() => {});
  listeners.forEach((fn) => fn());
}

/**
 * Keeps the phone's own places in step with the apps inside בית:
 * search, Siri and Shortcuts (setAppIndex), the long-press menu of בית's
 * icon, each app's own entry in the widget list, and בית's icon badge
 * (the sum of the apps' badges). See engine/appSystem.js.
 */
export default function useAppSystem({ ready, fullConfig }) {
  const latest = useRef(fullConfig);
  latest.current = fullConfig;
  const timer = useRef(null);
  const slots = useRef(null);
  const lastBadge = useRef(-1);

  const push = async () => {
    try {
      if (!recentLoaded) {
        recentLoaded = true;
        try {
          recent = JSON.parse((await AsyncStorage.getItem(RECENT_KEY)) || "[]") || [];
        } catch {
          recent = [];
        }
      }
      if (!slots.current) {
        try {
          slots.current = JSON.parse((await AsyncStorage.getItem(SLOTS_KEY)) || "{}") || {};
        } catch {
          slots.current = {};
        }
      }
      const c = latest.current || {};
      const apps = getMiniApps(c);
      const index = appIndex(apps, [{ id: SALARY_APP_ID, name: t("שכר"), emoji: "💰", color: "#3E8ED0" }]);

      // Each app that made its own widget keeps its own place in the phone's
      // widget list. Apps without one (icon and name only) get no place; the
      // "אפליקציות בית" widget shows them.
      const withWidget = widgetFeed({ apps, stores: c.miniAppData || {}, extra: builtInWidgets() })
        .apps.filter((a) => !a.basic)
        .map((a) => a.id);
      const nextSlots = assignSlots(slots.current, withWidget);
      if (JSON.stringify(nextSlots) !== JSON.stringify(slots.current)) {
        slots.current = nextSlots;
        AsyncStorage.setItem(SLOTS_KEY, JSON.stringify(nextSlots)).catch(() => {});
      }
      setAppIndex(index, nextSlots);

      // Long-press on בית's icon: the apps opened last (after the shift's actions).
      setQuickActionItems(appQuickActions(index.filter((a) => a.id !== SALARY_APP_ID), recent), "apps");

      // בית's icon: the sum of the apps' badges.
      const total = badgeTotal(index);
      if (total !== lastBadge.current && (Platform.OS === "ios" || Platform.OS === "android")) {
        lastBadge.current = total;
        try {
          await require("expo-notifications").setBadgeCountAsync(total);
        } catch {}
      }
      // Android: each app's own home screen icon gets its count drawn on it.
      if (Platform.OS === "android") setShortcutBadges(Object.fromEntries(index.map((a) => [a.id, a.badge || 0])));
    } catch (e) {
      console.warn("apps: could not update the phone's lists", e);
    }
  };
  const later = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(push, DEBOUNCE_MS);
  };

  useEffect(() => {
    if (!ready) return undefined;
    later();
    return () => clearTimeout(timer.current);
  }, [ready, fullConfig?.miniApps]);

  // Apps' watched addresses need the background task even with no background scripts.
  useEffect(() => {
    if (!ready) return;
    const { hasWatches } = require("../engine/appWatches.js");
    const { syncBackgroundTask } = require("../engine/scripts/background.js");
    hasWatches().then((w) => syncBackgroundTask(w, "watches")).catch(() => {});
  }, [ready]);

  useEffect(() => {
    if (!ready) return undefined;
    listeners.add(later);
    const sub = AppState.addEventListener("change", (s) => s === "background" && push());
    return () => {
      listeners.delete(later);
      sub.remove();
    };
  }, [ready]);
}
