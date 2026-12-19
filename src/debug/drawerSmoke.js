// TEMPORARY diagnostics for the side menu's tap-outside-to-close on device.
// Active only in a CI build made with EXPO_PUBLIC_DRAWER_SMOKE=1.
import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";

export const DRAWER_SMOKE = process.env.EXPO_PUBLIC_DRAWER_SMOKE === "1";

const lines = [];
const listeners = new Set();

export function smokeLog(...args) {
  if (!DRAWER_SMOKE) return;
  const msg = args
    .map((a) => (typeof a === "string" ? a : JSON.stringify(a)))
    .join(" ");
  console.log("[DRAWERSMOKE] " + msg);
  lines.push(msg);
  if (lines.length > 40) lines.shift();
  listeners.forEach((l) => l([...lines]));
}

if (DRAWER_SMOKE && global.ErrorUtils) {
  const prev = global.ErrorUtils.getGlobalHandler();
  global.ErrorUtils.setGlobalHandler((e, fatal) => {
    smokeLog("JS ERROR", String(e?.message));
    prev?.(e, fatal);
  });
}

export function SmokeOverlay() {
  const [l, setL] = useState(lines);
  useEffect(() => {
    listeners.add(setL);
    return () => listeners.delete(setL);
  }, []);
  if (!DRAWER_SMOKE) return null;
  return (
    <View
      pointerEvents="none"
      style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: 4, backgroundColor: "rgba(0,0,0,0.8)", zIndex: 99999, elevation: 99999 }}
    >
      {l.slice(-22).map((t, i) => (
        <Text key={i} style={{ color: "#0f0", fontSize: 9, textAlign: "left", writingDirection: "ltr" }}>
          {t}
        </Text>
      ))}
    </View>
  );
}
