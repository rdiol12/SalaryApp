import { useMemo } from "react";
import "./blocks/index.js";
import { isKnownBlockType } from "./registry.js";
import { DEFAULT_LAYOUT, validateLayout } from "./layout.js";

/**
 * The layout the app draws: the user's own (config.uiLayout) when there is
 * one and it is usable, otherwise the default.
 *
 * The user's layout lives in the person-level config, so it is saved with
 * the other settings and travels in backups and restores.
 */
export default function useLayout(savedLayout) {
  return useMemo(() => {
    if (!savedLayout) return DEFAULT_LAYOUT;
    const { layout, problems } = validateLayout(savedLayout, isKnownBlockType);
    if (problems.length) console.warn("[engine] layout problems:", problems);
    return layout;
  }, [savedLayout]);
}
