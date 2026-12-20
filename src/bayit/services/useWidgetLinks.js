import { useEffect, useRef, useState } from "react";
import { Linking } from "react-native";
import { viewFromUrl } from "../../apps/salary/utils/widgetLinks.js";

/**
 * Tapping the widget (outside its buttons) opens the app on the screen the
 * link names. Runs after settings are loaded, so it wins over the start
 * screen chosen in settings.
 */
export default function useWidgetLinks({ ready, enabledModules, onView }) {
  const [pending, setPending] = useState(null);
  const handled = useRef(null);

  useEffect(() => {
    const take = (url) => {
      const view = viewFromUrl(url);
      if (view) setPending({ view, at: Date.now() });
    };
    Linking.getInitialURL().then(take).catch(() => {});
    const sub = Linking.addEventListener("url", ({ url }) => take(url));
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!ready || !pending || handled.current === pending) return;
    handled.current = pending;
    if ((enabledModules || {})[pending.view] !== false) onView(pending.view);
  }, [ready, pending]);
}
