import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { widgetFeed } from "../engine/appWidgets.js";
import { getMiniApps } from "../engine/miniApps.js";
import { setAppWidgets } from "../../shared/widgetBridge.js";
import { builtInWidgets, onBuiltInWidgets } from "../../shared/appWidgetEntries.js";
import { isRTL } from "../../shared/i18n";

const DEBOUNCE_MS = 500;

/**
 * Keeps the "אפליקציות בית" widget up to date: whenever an app, its widget
 * or its data changes, בית rebuilds the feed of every app's widget and
 * hands it to the phone. The apps don't need to be open or do anything:
 * בית fills their {{slots}} from their stores itself.
 */
export default function useAppWidgets({ ready, fullConfig }) {
  const latest = useRef(fullConfig);
  latest.current = fullConfig;
  const timer = useRef(null);

  const push = () => {
    try {
      const c = latest.current || {};
      const feed = widgetFeed({ apps: getMiniApps(c), stores: c.miniAppData || {}, extra: builtInWidgets() });
      setAppWidgets({ ...feed, rtl: isRTL() });
    } catch (e) {
      console.warn("widget: could not build the apps feed", e);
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
  }, [ready, fullConfig?.miniApps, fullConfig?.miniAppData]);

  useEffect(() => {
    if (!ready) return undefined;
    const off = onBuiltInWidgets(later);
    const sub = AppState.addEventListener("change", (s) => s === "background" && push());
    return () => {
      off();
      sub.remove();
    };
  }, [ready]);
}
