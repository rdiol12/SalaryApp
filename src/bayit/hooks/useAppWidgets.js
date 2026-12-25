import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { widgetFeed } from "../engine/appWidgets.js";
import { getMiniApps } from "../engine/miniApps.js";
import { setAppWidgets, setAppIcons } from "../../shared/widgetBridge.js";
import { builtInWidgets, onBuiltInWidgets } from "../../shared/appWidgetEntries.js";
import { isRTL } from "../../shared/i18n";

const DEBOUNCE_MS = 500;

/**
 * Keeps the "אפליקציות בית" widget up to date: whenever an app, its widget
 * or its data changes, בית rebuilds the feed of every app's widget and
 * hands it to the phone. The apps don't need to be open or do anything:
 * בית fills their {{slots}} from their stores itself.
 */
export default function useAppWidgets({ ready, fullConfig, ipaApps = [], iconUri = null }) {
  const latest = useRef(fullConfig);
  latest.current = fullConfig;
  const ipaRef = useRef(ipaApps);
  ipaRef.current = ipaApps;
  const lastIcons = useRef(null);
  const timer = useRef(null);

  const push = () => {
    try {
      const c = latest.current || {};
      const ipa = ipaRef.current || [];
      // The .ipa apps' icon pictures first, so the widget finds them.
      if (iconUri) {
        const icons = {};
        for (const a of ipa) if (a?.id && a.icon) icons[`ipa-${a.id}`] = iconUri(a.icon);
        // A new picture keeps its path, so its stamp is part of the key.
        const key = JSON.stringify([icons, ipa.map((a) => a?.iconStamp || 0)]);
        if (key !== lastIcons.current && setAppIcons(icons)) lastIcons.current = key;
      }
      const feed = widgetFeed({ apps: getMiniApps(c), stores: c.miniAppData || {}, extra: builtInWidgets(), ipa });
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
  }, [ready, fullConfig?.miniApps, fullConfig?.miniAppData, ipaApps]);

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
