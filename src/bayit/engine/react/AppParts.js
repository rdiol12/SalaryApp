/**
 * Bigger parts for apps in "האפליקציות שלי", drawn by the app itself so
 * dragging and pickers stay smooth (the sandbox only hears the result):
 *  - BottomSheet: slides up, follows the finger, closes with a pull down;
 *  - DatePicker: the phone's own date / time picker;
 *  - SwipeRow: a row with buttons behind it, shown by a sideways swipe;
 *  - StackHost / StackScreen: the screens of <Stack>, which slide with the finger;
 *  - DrawPad: a drawing surface, the line follows the finger with no round trip;
 *  - TouchArea / Follow: a part that sticks to the finger (games, sliders);
 *  - SwipeArea: hears a sideways swipe (next / previous month), taps inside still work.
 */
import React, { useContext, useEffect, useRef, useState } from "react";
import { View, Pressable, Platform, Text as RNText, Animated, Easing, useWindowDimensions } from "react-native";
import Svg, { Path } from "react-native-svg";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import { Ionicons } from "@expo/vector-icons";
import Reanimated, { useAnimatedStyle } from "react-native-reanimated";
import SwipeSheet from "../../../shared/components/SwipeSheet.js";
import { darkTheme as T } from "../../../shared/theme.js";
import { AppIdContext, activeAppId } from "../activeApp.js";

/**
 * header: what stays above the scrolling part (from <SheetHeader>); dragging
 * it moves the sheet. padding: the scrolling part's padding (default 16).
 * handleBackground: the color behind the handle (to match a colored header).
 */
export function AppBottomSheet({ visible, backgroundColor, handleColor, handleBackground, style, padding, header, onClose, children }) {
  const pad = Number.isFinite(Number(padding)) ? Number(padding) : 16;
  return (
    <SwipeSheet visible={!!visible} onClose={onClose || (() => {})} backgroundColor={backgroundColor || T.cardBg}>
      {({ dragHandlers, SheetScrollView }) => (
        <View style={{ flex: 1 }}>
          <View {...dragHandlers}>
            <View style={{ alignItems: "center", paddingTop: 10, paddingBottom: 8, backgroundColor: handleBackground || "transparent" }}>
              <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: handleColor || "#8884" }} />
            </View>
            {header}
          </View>
          <SheetScrollView contentContainerStyle={[{ padding: pad, paddingBottom: 40 }, style]} keyboardShouldPersistTaps="handled">
            {children}
          </SheetScrollView>
        </View>
      )}
    </SwipeSheet>
  );
}

const pad = (n) => String(n).padStart(2, "0");
/** What the app gets back: local date and time as text, and the time in ms. */
export const pickedValue = (d) => ({
  date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
  time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  iso: d.toISOString(),
  ms: d.getTime(),
});
/** The app's value: ms, an ISO text, "YYYY-MM-DD" or "HH:MM" (today). */
export function toDate(value, now = new Date()) {
  if (typeof value === "string" && /^\d{1,2}:\d{2}$/.test(value)) {
    const [h, m] = value.split(":").map(Number);
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m);
  }
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split("-").map(Number);
    return new Date(y, m - 1, d);
  }
  const d = value == null ? now : new Date(value);
  return Number.isFinite(d.getTime()) ? d : now;
}

export function AppDatePicker({ value, mode = "date", minimumDate, maximumDate, display, textColor, accentColor, themeVariant, style, onChange }) {
  const date = toDate(value);
  const m = ["date", "time", "datetime"].includes(mode) ? mode : "date";
  const emit = (d) => d && onChange?.(pickedValue(d));
  const limits = { minimumDate: minimumDate == null ? undefined : toDate(minimumDate), maximumDate: maximumDate == null ? undefined : toDate(maximumDate) };
  if (Platform.OS === "web") {
    const type = m === "datetime" ? "datetime-local" : m;
    const v = pickedValue(date);
    return React.createElement("input", {
      type,
      value: m === "date" ? v.date : m === "time" ? v.time : `${v.date}T${v.time}`,
      onChange: (e) => e.target.value && emit(toDate(m === "datetime" ? new Date(e.target.value).getTime() : e.target.value)),
      style: { fontSize: 16, padding: 8, borderRadius: 8, border: "1px solid #8886", colorScheme: themeVariant === "light" ? "light" : "dark" },
    });
  }
  let Picker;
  try {
    Picker = require("@react-native-community/datetimepicker");
  } catch {
    return null;
  }
  if (Platform.OS === "android") {
    // Android's picker is a dialog: a button with the value opens it.
    const label = m === "date" ? pickedValue(date).date : m === "time" ? pickedValue(date).time : `${pickedValue(date).date} ${pickedValue(date).time}`;
    const open = (mode2, base, then) =>
      Picker.DateTimePickerAndroid.open({ value: base, mode: mode2, is24Hour: true, ...limits, onChange: (e, d) => e.type === "set" && d && then(d) });
    return (
      <Pressable
        onPress={() => (m === "datetime" ? open("date", date, (d) => open("time", d, emit)) : open(m, date, emit))}
        style={[{ paddingVertical: 10, paddingHorizontal: 14, borderRadius: 10, backgroundColor: "#8882", alignSelf: "flex-start" }, style]}
      >
        <RNText style={{ color: textColor || T.text, fontSize: 16 }}>{label}</RNText>
      </Pressable>
    );
  }
  const Comp = Picker.default;
  return (
    <Comp
      value={date}
      mode={m}
      display={["spinner", "compact", "inline", "default"].includes(display) ? display : "compact"}
      textColor={textColor}
      accentColor={accentColor}
      themeVariant={themeVariant === "light" ? "light" : "dark"}
      {...limits}
      onChange={(e, d) => e?.type !== "dismissed" && emit(d)}
      style={style}
    />
  );
}

/**
 * The buttons behind a SwipeRow stay invisible until that side is swiped.
 * Without this they showed through while the row faded in (the red and
 * blue flash on the calendar's shift card; same fix as PR 50).
 */
function SwipeActions({ progress, children }) {
  const shown = useAnimatedStyle(() => ({ opacity: progress && progress.value > 0 ? 1 : 0 }));
  return <Reanimated.View style={[{ flexDirection: "row" }, shown]}>{children}</Reanimated.View>;
}

export function AppSwipeRow({ actions, leftActions, style, onAction, children }) {
  const ref = useRef(null);
  let Swipeable;
  try {
    Swipeable = require("react-native-gesture-handler/ReanimatedSwipeable").default;
  } catch {
    return <View style={style}>{children}</View>;
  }
  const side = (list) =>
    Array.isArray(list) && list.length
      ? (progress) => (
          <SwipeActions progress={progress}>
            {list.slice(0, 4).map((a) => (
              <Pressable
                key={String(a.key)}
                accessibilityLabel={String(a.label || a.key)}
                onPress={() => {
                  ref.current?.close?.();
                  onAction?.(String(a.key));
                }}
                style={{ width: 76, alignItems: "center", justifyContent: "center", backgroundColor: a.color || "#FF6B6B", gap: 2 }}
              >
                {a.icon ? <Ionicons name={a.icon} size={20} color={a.textColor || "#fff"} /> : null}
                {a.label ? <RNText style={{ color: a.textColor || "#fff", fontSize: 12, fontWeight: "600" }}>{String(a.label)}</RNText> : null}
              </Pressable>
            ))}
          </SwipeActions>
        )
      : undefined;
  return (
    <Swipeable ref={ref} renderRightActions={side(actions)} renderLeftActions={side(leftActions)} overshootRight={false} overshootLeft={false} containerStyle={style}>
      {children}
    </Swipeable>
  );
}

const NATIVE = Platform.OS !== "web";
// Where a swipe "back" starts: the screen's leading edge.
export const EDGE = 32;
export const fromEdge = (x0, width, rtl) => (rtl ? x0 > width - EDGE : x0 < EDGE);
/** A finished back swipe: far enough, or a quick flick. */
export const swipedBack = (moved, speed, width) => moved > width * 0.33 || (moved > 24 && speed > 0.5);

// The screens that a swipe back can move right now: the last is on top.
// Several apps can be open at once; only the one on screen is asked.
const swipeTargets = [];
export const backSwipeTarget = () => {
  const on = activeAppId();
  for (let i = swipeTargets.length - 1; i >= 0; i--) if ((swipeTargets[i].appId || null) === on) return swipeTargets[i];
  return null;
};

/**
 * The screens of a <Stack>. Every open screen stays alive (so going back
 * finds it as it was left); the top one follows a swipe from the edge, and
 * the one under it slides in beside it. `away` is how far the top screen has
 * moved off, 0 to 1.
 */
const StackContext = React.createContext(null);

export function AppStackHost({ style, children }) {
  const away = useRef(new Animated.Value(0)).current;
  return (
    <StackContext.Provider value={away}>
      <View style={[{ flex: 1, overflow: "hidden" }, style]}>{children}</View>
    </StackContext.Provider>
  );
}

export function AppStackScreen({ role = "top", swipe, animate, rtl, style, onBack, children }) {
  const own = useRef(new Animated.Value(0)).current;
  const away = useContext(StackContext) || own;
  const { width } = useWindowDimensions();
  const sign = rtl ? -1 : 1;
  // Slides back in from the side after the screen above it was closed by a button.
  const shift = useRef(new Animated.Value(0)).current;
  // A new screen starts off screen, before its first frame.
  useState(() => {
    if (animate && role === "top") away.setValue(1);
    return 0;
  });
  useEffect(() => {
    if (animate && role === "top") Animated.timing(away, { toValue: 0, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE }).start();
  }, []);
  const lastRole = useRef(role);
  useEffect(() => {
    if (role === "top" && lastRole.current !== "top") {
      away.stopAnimation((v) => {
        away.setValue(0);
        if (v < 0.5) {
          shift.setValue(-sign * width * 0.3);
          Animated.timing(shift, { toValue: 0, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE }).start();
        }
      });
    }
    lastRole.current = role;
  }, [role]);

  // The swipe itself is one native gesture on the whole app (MiniAppScreen):
  // it asks backSwipeTarget() for the screen to move. (A JS PanResponder here
  // did not get the moves on the phone.)
  const live = useRef({});
  live.current = { onBack };
  const appId = useContext(AppIdContext);
  const canSwipe = !!swipe && role === "top";
  useEffect(() => {
    if (!canSwipe) return undefined;
    const target = {
      appId,
      // p: how far the screen is off, 0 to 1.
      move: (p) => away.setValue(Math.max(0, Math.min(1, p))),
      end: (done) =>
        Animated.timing(away, { toValue: done ? 1 : 0, duration: 180, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE }).start(
          () => done && live.current.onBack?.(),
        ),
    };
    swipeTargets.push(target);
    return () => {
      const i = swipeTargets.indexOf(target);
      if (i >= 0) swipeTargets.splice(i, 1);
    };
  }, [canSwipe]);

  if (role === "hidden") return <View style={{ display: "none" }}>{children}</View>;
  const x = away.interpolate({ inputRange: [0, 1], outputRange: role === "top" ? [0, sign * width] : [-sign * width, 0] });
  return (
    <Animated.View
      pointerEvents={role === "top" ? "auto" : "none"}
      style={[{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0 }, style, { transform: [{ translateX: Animated.add(x, shift) }] }]}
    >
      {children}
    </Animated.View>
  );
}

/** A line through points, as an SVG path. */
export const strokePath = (pts) =>
  Array.isArray(pts) && pts.length ? "M" + pts.map((p) => p[0] + "," + p[1]).join(" L") + (pts.length === 1 ? " l0.1,0" : "") : "";

/**
 * A drawing surface. The line under the finger is drawn here, at once; the
 * app only hears about a finished line: onStroke({ c, w, p: [[x, y], ...] }).
 * strokes: the lines to show, in the same shape.
 */
export function AppDrawPad({ strokes, color = "#000", width = 4, style, onStroke }) {
  const [live, setLive] = useState(null);
  const cur = useRef(null);
  const ink = useRef({});
  ink.current = { color, width, onStroke };
  const count = Array.isArray(strokes) ? strokes.length : 0;
  // The finished line stays until the app sends it back in `strokes`.
  useEffect(() => setLive(null), [count]);
  // A native gesture (not the JS responder), so every move of the finger
  // arrives on the phone. x and y are inside the pad.
  const at = (e) => [Math.round(e.x), Math.round(e.y)];
  const finish = () => {
    const st = cur.current;
    cur.current = null;
    if (st) ink.current.onStroke?.(st);
  };
  const pan = usePanGesture({
    disableReanimated: true,
    minDistance: 0,
    onBegin: (e) => {
      cur.current = { c: ink.current.color, w: ink.current.width, p: [at(e)] };
      setLive({ ...cur.current });
    },
    onUpdate: (e) => {
      const st = cur.current;
      if (!st) return;
      const [x, y] = at(e);
      const last = st.p[st.p.length - 1];
      if (Math.abs(x - last[0]) + Math.abs(y - last[1]) < 2) return;
      st.p.push([x, y]);
      setLive({ c: st.c, w: st.w, p: st.p.slice() });
    },
    onFinalize: finish,
  });
  const all = [...(Array.isArray(strokes) ? strokes : []), ...(live ? [live] : [])];
  return (
    <View style={[{ overflow: "hidden" }, style]}>
      <Svg width="100%" height="100%">
        {all.map((s, i) => (
          <Path key={i} d={strokePath(s.p)} stroke={s.c || "#000"} strokeWidth={Number(s.w) || 4} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        ))}
      </Svg>
      {/* Above the drawing, so positions are always on the paper. */}
      <GestureDetector gesture={pan}>
        <View collapsable={false} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} />
      </GestureDetector>
    </View>
  );
}

/**
 * An area that tracks the finger. <Follow> parts inside it move with the
 * finger right here; the app hears where it is at most every `every` ms:
 * onMove({ x, y }), and onDrop({ x, y }) when the finger lifts.
 */
const FingerContext = React.createContext(null);

export function AppTouchArea({ startX = 0, startY = 0, every = 40, style, onMove, onDrop, children }) {
  const pos = useRef(new Animated.ValueXY({ x: Number(startX) || 0, y: Number(startY) || 0 })).current;
  const live = useRef({});
  live.current = { onMove, onDrop, every: Math.max(16, Number(every) || 40) };
  const sent = useRef(0);
  const where = (e) => ({ x: Math.round(e.x), y: Math.round(e.y) });
  const move = (e, force) => {
    const p = where(e);
    pos.setValue(p);
    const now = Date.now();
    if (force || now - sent.current >= live.current.every) {
      sent.current = now;
      live.current.onMove?.(p);
    }
  };
  const pan = usePanGesture({
    disableReanimated: true,
    minDistance: 0,
    onBegin: (e) => move(e, true),
    onUpdate: (e) => move(e, false),
    onFinalize: (e) => {
      const p = where(e);
      live.current.onMove?.(p);
      live.current.onDrop?.(p);
    },
  });
  return (
    <FingerContext.Provider value={pos}>
      <GestureDetector gesture={pan}>
        <View collapsable={false} style={style}>
          {children}
        </View>
      </GestureDetector>
    </FingerContext.Provider>
  );
}

/** Moves with the finger of the <TouchArea> around it. axis: "x" | "y" | "both". */
export function AppFollow({ axis = "both", offsetX = 0, offsetY = 0, style, children }) {
  const pos = useContext(FingerContext);
  if (!pos) return <View style={style}>{children}</View>;
  const transform = [];
  if (axis !== "y") transform.push({ translateX: Animated.add(pos.x, Number(offsetX) || 0) });
  if (axis !== "x") transform.push({ translateY: Animated.add(pos.y, Number(offsetY) || 0) });
  return (
    <Animated.View pointerEvents="none" style={[{ position: "absolute", left: 0, top: 0 }, style, { transform }]}>
      {children}
    </Animated.View>
  );
}

/**
 * Gestures of the screen around an app, by name: a SwipeArea named
 * "month" uses the screen's own month swipe, so the tab swipe behind it
 * waits for it (ReactTree's gestureRefs).
 */
export const GestureRefsContext = React.createContext(null);

/**
 * A sideways swipe of at least `distance` points: onSwipe("left" | "right")
 * when the finger lifts. Taps and up-down scrolling inside still work.
 */
export function AppSwipeArea({ distance = 100, gesture, style, onSwipe, children }) {
  const refs = useContext(GestureRefsContext);
  let GH;
  try {
    GH = require("react-native-gesture-handler");
  } catch {
    return <View style={style}>{children}</View>;
  }
  const min = Math.max(20, Number(distance) || 100);
  return (
    <GH.PanGestureHandler
      ref={gesture && refs ? refs[gesture] : undefined}
      activeOffsetX={[-40, 40]}
      failOffsetY={[-40, 40]}
      onHandlerStateChange={({ nativeEvent: e }) => {
        if (e.state !== GH.State.END || Math.abs(e.translationX) < min) return;
        onSwipe?.(e.translationX < 0 ? "left" : "right");
      }}
    >
      <View style={style} collapsable={false}>
        {children}
      </View>
    </GH.PanGestureHandler>
  );
}
