// Temporary diagnostics for the gorhom sheets that stopped opening after
// the Expo 58 upgrade. Active only in a CI simulator build made with
// EXPO_PUBLIC_SHEET_SMOKE=1; inert (and tree-shaken) in normal builds.
import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";

export const SHEET_SMOKE = process.env.EXPO_PUBLIC_SHEET_SMOKE === "1";

const lines = [];
const listeners = new Set();

export function smokeLog(...args) {
  if (!SHEET_SMOKE) return;
  const msg = args
    .map((a) => (typeof a === "string" ? a : JSON.stringify(a)))
    .join(" ");
  console.log("[SHEETSMOKE] " + msg);
  lines.push(msg);
  if (lines.length > 40) lines.shift();
  listeners.forEach((l) => l([...lines]));
}

if (SHEET_SMOKE && global.ErrorUtils) {
  const prev = global.ErrorUtils.getGlobalHandler();
  global.ErrorUtils.setGlobalHandler((e, fatal) => {
    smokeLog("JS ERROR", fatal ? "fatal" : "", String(e?.message), String(e?.stack).slice(0, 300));
    prev?.(e, fatal);
  });
  const origWarn = console.warn;
  console.warn = (...a) => {
    smokeLog("WARN", ...a.map(String));
    origWarn(...a);
  };
  const origErr = console.error;
  console.error = (...a) => {
    smokeLog("ERROR", ...a.map(String));
    origErr(...a);
  };
}

export function SmokeOverlay() {
  const [l, setL] = useState(lines);
  useEffect(() => {
    listeners.add(setL);
    return () => listeners.delete(setL);
  }, []);
  if (!SHEET_SMOKE) return null;
  return (
    <View
      pointerEvents="none"
      style={{ position: "absolute", left: 0, right: 0, top: 50, padding: 4, backgroundColor: "rgba(0,0,0,0.75)", zIndex: 99999, elevation: 99999 }}
    >
      {l.slice(-25).map((t, i) => (
        <Text key={i} style={{ color: "#0f0", fontSize: 9, textAlign: "left", writingDirection: "ltr" }}>
          {t}
        </Text>
      ))}
    </View>
  );
}
