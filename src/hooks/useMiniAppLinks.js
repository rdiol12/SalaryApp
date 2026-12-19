import { useEffect, useRef, useState } from "react";
import { Linking } from "react-native";
import { miniAppIdFromUrl } from "../engine/miniApps.js";

/**
 * A mini app's home screen icon opens salarypro://app?id=<id>: open that
 * mini app, once settings are loaded (on launch and while running).
 */
export default function useMiniAppLinks({ ready, onOpen }) {
  const [pending, setPending] = useState(null);
  const handled = useRef(null);

  useEffect(() => {
    const take = (url) => {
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
    onOpen(pending.id);
  }, [ready, pending]);
}
