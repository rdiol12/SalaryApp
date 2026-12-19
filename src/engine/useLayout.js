import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import "./blocks/index.js";
import { isKnownBlockType } from "./registry.js";
import { DEFAULT_LAYOUT, LAYOUT_KEY, validateLayout } from "./layout.js";

/**
 * The layout the app draws: the user's saved one when there is one and it
 * is usable, otherwise the default. Starts with the default, so the app
 * never waits on it.
 */
export default function useLayout() {
  const [layout, setLayout] = useState(DEFAULT_LAYOUT);

  useEffect(() => {
    let cancelled = false;
    AsyncStorage.getItem(LAYOUT_KEY)
      .then((raw) => {
        if (cancelled || !raw) return;
        const { layout: usable, problems } = validateLayout(JSON.parse(raw), isKnownBlockType);
        if (problems.length) console.warn("[engine] layout problems:", problems);
        setLayout(usable);
      })
      .catch((e) => console.warn("[engine] could not load layout", e));
    return () => {
      cancelled = true;
    };
  }, []);

  return layout;
}
