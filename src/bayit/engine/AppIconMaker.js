/**
 * An app's picture (its emoji on its color), drawn off screen and given back
 * as a PNG (base64): for its home screen icon and its notifications.
 * Falls back to the plain icon where the phone can't draw it.
 */
import React, { useEffect, useRef } from "react";
import { View, Platform } from "react-native";
import Svg, { Rect, Text as SvgText, Defs, LinearGradient, Stop } from "react-native-svg";
import { plainIconBase64 } from "./iconPng.js";

const IconMaker = React.forwardRef(function IconMaker({ app }, ref) {
  const svg = useRef(null);
  React.useImperativeHandle(ref, () => ({
    capture: () =>
      new Promise((resolve) => {
        const fallback = () => resolve(plainIconBase64(app.color));
        if (!svg.current?.toDataURL || Platform.OS === "web") return fallback();
        const timer = setTimeout(fallback, 1500);
        try {
          svg.current.toDataURL(
            (b64) => {
              clearTimeout(timer);
              resolve(b64 || plainIconBase64(app.color));
            },
            { width: 180, height: 180 },
          );
        } catch {
          clearTimeout(timer);
          fallback();
        }
      }),
  }));
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: -1000, top: 0, width: 180, height: 180, opacity: 0 }}>
      <Svg ref={svg} width={180} height={180} viewBox="0 0 180 180">
        <Defs>
          <LinearGradient id="g" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={app.color || "#3E8ED0"} stopOpacity="1" />
            <Stop offset="1" stopColor={app.color || "#3E8ED0"} stopOpacity="0.8" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="180" height="180" fill="url(#g)" />
        <SvgText x="90" y="118" fontSize="96" textAnchor="middle">
          {app.emoji || "📱"}
        </SvgText>
      </Svg>
    </View>
  );
});

export default IconMaker;

/** What the drawn picture depends on: redrawn when it changes. Pure. */
export const notifyIconKey = (app) => `${app?.emoji || ""}|${app?.color || ""}`;

/** Apps whose notification picture is drawn from the emoji (not a photo). Pure. */
export const drawsNotifyIcon = (app) =>
  app?.permissions?.notifications === true && app.notifyPicture !== "photo" && app.notifyPicture !== "home";

/**
 * Keeps each app's notification picture up to date while בית runs: when an
 * app's notifications are on (also when the app itself just asked) and its
 * emoji or color changed, draws the picture again, one app at a time.
 */
export function NotifyIconKeeper({ apps }) {
  const maker = useRef(null);
  const done = useRef(new Map()); // app id -> key already drawn (this run)
  const [, redraw] = React.useState(0);
  const loaded = useRef(new Set());
  const next = (apps || []).find((a) => drawsNotifyIcon(a) && done.current.get(a.id) !== notifyIconKey(a));

  useEffect(() => {
    if (!next || Platform.OS === "web") return undefined;
    let gone = false;
    const key = notifyIconKey(next);
    const { readNotifyIconKey, saveAppNotificationIcon, writeNotifyIconKey } = require("./appNotifications.js");
    (async () => {
      try {
        // Already drawn in an earlier run of the app.
        if (!loaded.current.has(next.id)) {
          loaded.current.add(next.id);
          if ((await readNotifyIconKey(next.id)) === key) return;
        }
        await new Promise((r) => setTimeout(r, 300)); // let the drawing render
        if (gone) return;
        const b64 = maker.current ? await maker.current.capture() : plainIconBase64(next.color);
        await saveAppNotificationIcon(next.id, b64);
        await writeNotifyIconKey(next.id, key);
      } catch (e) {
        console.warn("[apps] notification picture", e?.message || e);
      } finally {
        if (!gone) {
          done.current.set(next.id, key);
          redraw((n) => n + 1);
        }
      }
    })();
    return () => {
      gone = true;
    };
  }, [next?.id, next && notifyIconKey(next)]);

  return next && Platform.OS !== "web" ? <IconMaker ref={maker} app={next} /> : null;
}
