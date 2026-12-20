/**
 * Bigger parts for apps in "האפליקציות שלי", drawn by the app itself so
 * dragging and pickers stay smooth (the sandbox only hears the result):
 *  - BottomSheet: slides up, follows the finger, closes with a pull down;
 *  - DatePicker: the phone's own date / time picker;
 *  - SwipeRow: a row with buttons behind it, shown by a sideways swipe.
 */
import React, { useRef } from "react";
import { View, Pressable, Platform, Text as RNText } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import SwipeSheet from "../../../shared/components/SwipeSheet.js";
import { darkTheme as T } from "../../../shared/theme.js";

export function AppBottomSheet({ visible, backgroundColor, handleColor, style, onClose, children }) {
  return (
    <SwipeSheet visible={!!visible} onClose={onClose || (() => {})} backgroundColor={backgroundColor || T.cardBg}>
      {({ dragHandlers, SheetScrollView }) => (
        <View style={{ flex: 1 }}>
          <View {...dragHandlers} style={{ alignItems: "center", paddingTop: 10, paddingBottom: 8 }}>
            <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: handleColor || "#8884" }} />
          </View>
          <SheetScrollView contentContainerStyle={[{ padding: 16, paddingBottom: 40 }, style]} keyboardShouldPersistTaps="handled">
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
      ? () => (
          <View style={{ flexDirection: "row" }}>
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
          </View>
        )
      : undefined;
  return (
    <Swipeable ref={ref} renderRightActions={side(actions)} renderLeftActions={side(leftActions)} overshootRight={false} overshootLeft={false} containerStyle={style}>
      {children}
    </Swipeable>
  );
}
