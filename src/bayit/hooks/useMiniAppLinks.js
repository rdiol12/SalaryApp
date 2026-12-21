import { useEffect, useRef, useState } from "react";
import { AppState, Linking, Platform } from "react-native";
import { miniAppIdFromUrl } from "../engine/miniApps.js";
import { widgetActionFromUrl } from "../engine/appWidgets.js";
import { appIdOfResponse } from "../engine/appNotifications.js";
import { appIdOfQuickAction, shareIdFromUrl } from "../engine/appSystem.js";
import { initialQuickAction, addQuickActionListener } from "../../apps/salary/utils/quickActions.js";
import { takePendingLink, addPendingLinkListener, takeSharedItems, addSharedListener } from "../../shared/widgetBridge.js";

/** A file handed to the app ("Open with SalaryPro"): file:// or content:// */
export const isOpenedFileUrl = (url) => typeof url === "string" && /^(file|content):\/\//i.test(url);

// The link Siri / Shortcuts left for בית, read once at start so בית can
// decide what to show first (peekStartLink) and still open it here.
let startLink = null;
/** The link left by Siri / Shortcuts, without using it up. */
export function peekStartLink() {
  if (!startLink) startLink = takePendingLink() || null;
  return startLink;
}
const takeLink = () => {
  const link = startLink || takePendingLink();
  startLink = null;
  return link;
};

/**
 * A mini app's home screen icon opens salarypro://app?id=<id>: open that
 * mini app, once settings are loaded (on launch and while running).
 * A file opened with SalaryPro from another app goes to onFile(url).
 * A tapped notification from an app opens that app too. A button on an
 * app's home screen widget passes its action: onOpen(id, { action }).
 * The same goes for an app on the long-press menu of בית's icon, and for
 * Siri / Shortcuts ("פתח את מים בבית", or one of the app's actions).
 * Things shared to בית from another app's share menu go to onShare(shares).
 */
export default function useMiniAppLinks({ ready, onOpen, onFile, onShare }) {
  const [pending, setPending] = useState(null);
  const handled = useRef(null);

  useEffect(() => {
    const take = (url) => {
      if (isOpenedFileUrl(url)) {
        setPending({ file: url, at: Date.now() });
        return;
      }
      if (shareIdFromUrl(url)) {
        shared();
        return;
      }
      const id = miniAppIdFromUrl(url);
      // A button on the app's widget adds its action (salarypro://app?id=..&action=..).
      if (id) setPending({ id, action: widgetActionFromUrl(url), at: Date.now() });
    };
    // The share menu: the items wait in the phone until בית takes them.
    const shared = () => {
      const shares = takeSharedItems();
      if (shares.length) setPending({ shares, at: Date.now() });
    };
    // Siri / Shortcuts leave the link for בית to open.
    const siri = () => {
      const link = takeLink();
      if (link) take(link);
    };
    Linking.getInitialURL().then(take).catch(() => {});
    const sub = Linking.addEventListener("url", ({ url }) => take(url));
    siri();
    shared();
    const siriSub = addPendingLinkListener(siri);
    const shareSub = addSharedListener(shared);
    const active = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      siri();
      shared();
    });
    // An app on the long-press menu of בית's icon.
    const quick = (action) => {
      const id = appIdOfQuickAction(action);
      if (id) setPending({ id, at: Date.now() });
    };
    quick(initialQuickAction());
    const quickSub = addQuickActionListener(quick);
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
      siriSub.remove();
      shareSub.remove();
      active.remove();
      quickSub.remove();
      tapSub?.remove?.();
    };
  }, []);

  useEffect(() => {
    if (!ready || !pending || handled.current === pending) return;
    handled.current = pending;
    if (pending.shares) onShare?.(pending.shares);
    else if (pending.file) onFile?.(pending.file);
    else onOpen(pending.id, pending.action ? { action: pending.action } : undefined);
  }, [ready, pending]);
}
