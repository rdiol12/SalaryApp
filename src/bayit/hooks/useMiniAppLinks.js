import { useEffect, useRef, useState } from "react";
import { Linking, Platform } from "react-native";
import { miniAppIdFromUrl } from "../engine/miniApps.js";
import { widgetActionFromUrl } from "../engine/appWidgets.js";
import { appIdOfResponse } from "../engine/appNotifications.js";

/** A file handed to the app ("Open with SalaryPro"): file:// or content:// */
export const isOpenedFileUrl = (url) => typeof url === "string" && /^(file|content):\/\//i.test(url);

/**
 * A mini app's home screen icon opens salarypro://app?id=<id>: open that
 * mini app, once settings are loaded (on launch and while running).
 * A file opened with SalaryPro from another app goes to onFile(url).
 * A tapped notification from an app opens that app too. A button on an
 * app's home screen widget passes its action: onOpen(id, { action }).
 */
export default function useMiniAppLinks({ ready, onOpen, onFile }) {
  const [pending, setPending] = useState(null);
  const handled = useRef(null);

  useEffect(() => {
    const take = (url) => {
      if (isOpenedFileUrl(url)) {
        setPending({ file: url, at: Date.now() });
        return;
      }
      const id = miniAppIdFromUrl(url);
      // A button on the app's widget adds its action (salarypro://app?id=..&action=..).
      if (id) setPending({ id, action: widgetActionFromUrl(url), at: Date.now() });
    };
    Linking.getInitialURL().then(take).catch(() => {});
    const sub = Linking.addEventListener("url", ({ url }) => take(url));
    // A tap on an app's notification (also the one that started בית).
    let tapSub = null;
    if (Platform.OS === "ios" || Platform.OS === "android") {
      try {
        const Notifications = require("expo-notifications");
        const tapped = (response) => {
          const id = appIdOfResponse(response);
          if (id) setPending({ id, at: Date.now() });
        };
        Notifications.getLastNotificationResponseAsync?.()
          .then((r) => {
            tapped(r);
            if (r) Notifications.clearLastNotificationResponseAsync?.().catch?.(() => {});
          })
          .catch(() => {});
        tapSub = Notifications.addNotificationResponseReceivedListener(tapped);
      } catch {}
    }
    return () => {
      sub.remove();
      tapSub?.remove?.();
    };
  }, []);

  useEffect(() => {
    if (!ready || !pending || handled.current === pending) return;
    handled.current = pending;
    if (pending.file) onFile?.(pending.file);
    else onOpen(pending.id, pending.action ? { action: pending.action } : undefined);
  }, [ready, pending]);
}
