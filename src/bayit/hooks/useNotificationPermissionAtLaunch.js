import { useEffect, useRef } from "react";
import {
  getNotificationStatus,
  ensureNotificationPermission,
} from "../../shared/notifications.js";

/**
 * Once the app is open (after onboarding), asks for notification permission
 * if it was never asked. iOS lists the app under Settings > Notifications
 * only after it asked once, so without this there was no way to allow
 * notifications until a shift first reached its alert time.
 */
export default function useNotificationPermissionAtLaunch({ ready }) {
  const doneRef = useRef(false);
  useEffect(() => {
    if (!ready || doneRef.current) return;
    doneRef.current = true;
    const t = setTimeout(async () => {
      if ((await getNotificationStatus()) === "undetermined")
        await ensureNotificationPermission();
    }, 1000);
    return () => clearTimeout(t);
  }, [ready]);
}
