import React, { useEffect, useState } from "react";
import { AccessibilityInfo, Platform, StyleSheet } from "react-native";
import { BlurView } from "expo-blur";
import {
  GlassView,
  isGlassEffectAPIAvailable,
  isLiquidGlassAvailable,
} from "expo-glass-effect";
import { darkTheme as T } from "../../constants/theme.js";

// iOS 26 Liquid Glass when the device has it; the old frosted blur
// everywhere else (older iOS, Android, web). Some iOS 26 betas lack the API
// and crash on GlassView, so both checks must pass.
let nativeGlass = false;
try {
  nativeGlass =
    Platform.OS === "ios" && isLiquidGlassAvailable() && isGlassEffectAPIAvailable();
} catch (e) {
  nativeGlass = false;
}

// "Reduce Transparency" in iOS accessibility settings turns glass off.
function useReduceTransparency() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (!nativeGlass) return undefined;
    let alive = true;
    AccessibilityInfo.isReduceTransparencyEnabled?.()
      .then((v) => alive && setReduced(!!v))
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.("reduceTransparencyChanged", (v) =>
      setReduced(!!v),
    );
    return () => {
      alive = false;
      sub?.remove?.();
    };
  }, []);
  return reduced;
}

export function useLiquidGlass() {
  const reduced = useReduceTransparency();
  return nativeGlass && !reduced;
}

/**
 * A see-through surface. On iOS 26 it is real Liquid Glass (refracts and
 * reacts to touch when `interactive`); elsewhere it is the blur the app
 * used before, with the style's own background and border.
 *
 * glassTint: optional color the glass is tinted with (e.g. the accent for
 * the add button). glassStyle: "regular" (default) or "clear".
 */
export default function GlassSurface({
  style,
  children,
  intensity,
  interactive = false,
  glassTint,
  glassStyle = "regular",
  pointerEvents,
  ...rest
}) {
  const glass = useLiquidGlass();

  if (glass) {
    // The glass draws its own fill and edge; an opaque background or a
    // hairline border on top would hide it.
    const {
      backgroundColor,
      borderWidth,
      borderColor,
      borderTopWidth,
      borderBottomWidth,
      ...glassOnly
    } = StyleSheet.flatten(style) || {};
    return (
      <GlassView
        {...rest}
        pointerEvents={pointerEvents}
        style={glassOnly}
        glassEffectStyle={glassStyle}
        isInteractive={interactive}
        tintColor={glassTint}
        colorScheme={T.isDark ? "dark" : "light"}
      >
        {children}
      </GlassView>
    );
  }

  return (
    <BlurView
      {...rest}
      pointerEvents={pointerEvents}
      intensity={intensity ?? T.glassIntensity}
      tint={T.isDark ? "dark" : "light"}
      style={style}
    >
      {children}
    </BlurView>
  );
}
