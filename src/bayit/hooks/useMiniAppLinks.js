import { useEffect, useRef, useState } from "react";
import { Linking } from "react-native";
import { miniAppIdFromUrl } from "../engine/miniApps.js";

/** A file handed to the app ("Open with SalaryPro"): file:// or content:// */
export const isOpenedFileUrl = (url) => typeof url === "string" && /^(file|content):\/\//i.test(url);

/**
 * A mini app's home screen icon opens salarypro://app?id=<id>: open that
 * mini app, once settings are loaded (on launch and while running).
 * A file opened with SalaryPro from another app goes to onFile(url).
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
      if (id) setPending({ id, at: Date.now() });
    };
    Linking.getInitialURL().then(take).catch(() => {});
    const sub = Linking.addEventListener("url", ({ url }) => take(url));
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!ready || !pending || handled.current === pending) return;
    handled.current = pending;
    if (pending.file) onFile?.(pending.file);
    else onOpen(pending.id);
  }, [ready, pending]);
}
