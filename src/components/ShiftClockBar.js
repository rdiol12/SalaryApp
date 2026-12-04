import React, { useEffect, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Animated,
  Alert,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { darkTheme as T } from "../constants/theme.js";
import useShiftClock from "../hooks/useShiftClock.js";
import useWorkAlert from "../hooks/useWorkAlert.js";
import { timeLabel } from "../utils/workAlert.js";
import useDailyTargetReminder from "../hooks/useDailyTargetReminder.js";
import { formatClock, formatHoursMinutes } from "../utils/dailyTarget.js";

export default function ShiftClockBar({ onShiftEnd, config, shifts, onClockChange }) {
  const {
    clockedIn,
    startTime,
    elapsed,
    formatElapsed,
    clockIn,
    clockOut,
    cancel,
  } = useShiftClock();
  // Tells the app when a shift starts or ends (the home screen widget shows it).
  const startMs = clockedIn && startTime ? startTime.getTime() : null;
  useEffect(() => {
    onClockChange?.(startMs ? new Date(startMs) : null);
  }, [startMs]);

  const { settings, approved, toggleApproved, reachTime, plannedEnd } =
    useWorkAlert({ clockedIn, startTime, config, shifts });
  const { target, reachedAt } = useDailyTargetReminder({
    config,
    shifts,
    clockedIn,
    startTime,
  });

  // "יעד היום 8:24" when idle, "יעד ב-16:54" while on shift.
  let targetLabel = null;
  if (target) {
    if (target.hours <= 0) targetLabel = "עמדת במינימום ✓";
    else if (clockedIn && reachedAt) targetLabel = `יעד ב-${formatClock(reachedAt)}`;
    else if (target.isWorkDay) targetLabel = `יעד היום ${formatHoursMinutes(target.hours)}`;
  }

  // Pulse animation when clocked in
  const pulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (clockedIn) {
      Animated.loop(
        Animated.sequence([
          Animated.timing(pulse, {
            toValue: 1.08,
            duration: 900,
            useNativeDriver: true,
          }),
          Animated.timing(pulse, {
            toValue: 1,
            duration: 900,
            useNativeDriver: true,
          }),
        ]),
      ).start();
    } else {
      pulse.stopAnimation();
      pulse.setValue(1);
    }
  }, [clockedIn]);

  const handlePress = async () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch {}

    if (!clockedIn) {
      await clockIn();
    } else {
      const result = await clockOut();
      if (result) {
        onShiftEnd(result);
      }
    }
  };

  const handleCancel = () => {
    Alert.alert("ביטול משמרת", "לבטל את המשמרת הנוכחית?", [
      { text: "לא", style: "cancel" },
      {
        text: "ביטול משמרת",
        style: "destructive",
        onPress: cancel,
      },
    ]);
  };

  const startLabel = startTime
    ? `${String(startTime.getHours()).padStart(2, "0")}:${String(
        startTime.getMinutes(),
      ).padStart(2, "0")}`
    : "";

  const passed = !!reachTime && Date.now() >= reachTime.getTime();
  const alertRow = reachTime ? (
    <View style={styles.alertRow}>
      <View style={styles.alertInfo}>
        <Ionicons
          name={passed ? "alert-circle" : "notifications-outline"}
          size={14}
          color={passed && !approved ? T.red : T.textSecondary}
        />
        <Text
          style={[styles.alertText, passed && !approved && { color: T.red }]}
        >
          {!clockedIn ? "משמרת ידנית: " : ""}
          {passed
            ? `עברת ${settings.thresholdHours} שעות`
            : `${settings.thresholdHours} שעות ב-${timeLabel(reachTime)}`}
          {!clockedIn && plannedEnd ? ` · סיום ${timeLabel(plannedEnd)}` : ""}
        </Text>
      </View>
      <TouchableOpacity
        style={[styles.approveChip, approved && styles.approveChipOn]}
        onPress={toggleApproved}
        activeOpacity={0.7}
      >
        <Ionicons
          name={approved ? "checkmark-circle" : "ellipse-outline"}
          size={15}
          color={approved ? "#fff" : T.textSecondary}
        />
        <Text style={[styles.approveText, approved && { color: "#fff" }]}>
          שעות נוספות אושרו היום
        </Text>
      </TouchableOpacity>
    </View>
  ) : null;

  if (!clockedIn) {
    return (
      <View>
        <TouchableOpacity
          style={styles.idleBar}
          onPress={handlePress}
          activeOpacity={0.75}
        >
          <Ionicons name="play-circle" size={22} color={T.accent} />
          <Text style={styles.idleText}>התחל משמרת</Text>
          {targetLabel ? <Text style={styles.idleTarget}>· {targetLabel}</Text> : null}
          <Ionicons name="time-outline" size={16} color={T.textSecondary} />
        </TouchableOpacity>
        {alertRow}
      </View>
    );
  }

  return (
    <View>
      <Animated.View
        style={[styles.activeBar, { transform: [{ scale: pulse }] }]}
      >
        {/* Live timer display */}
        <View style={styles.timerSection}>
          <Text style={styles.elapsed}>{formatElapsed()}</Text>
          <Text style={styles.since}>
            מ-{startLabel}
            {targetLabel ? ` · ${targetLabel}` : ""}
          </Text>
        </View>

        {/* Stop button */}
        <TouchableOpacity
          style={styles.stopBtn}
          onPress={handlePress}
          activeOpacity={0.7}
        >
          <Ionicons name="stop-circle" size={20} color="#fff" />
          <Text style={styles.stopText}>סיום</Text>
        </TouchableOpacity>

        {/* Cancel (trash) */}
        <TouchableOpacity
          style={styles.cancelBtn}
          onPress={handleCancel}
          activeOpacity={0.7}
        >
          <Ionicons name="close-circle-outline" size={20} color={T.red} />
        </TouchableOpacity>
      </Animated.View>
      {alertRow}
    </View>
  );
}

const styles = StyleSheet.create({
  idleBar: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 20,
    marginHorizontal: 16,
    marginVertical: 6,
    backgroundColor: T.accentLight,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: T.accent + "50",
  },
  idleText: {
    color: T.accent,
    fontSize: 14,
    fontWeight: "700",
  },
  idleTarget: {
    color: T.textSecondary,
    fontSize: 12,
    fontWeight: "600",
  },

  activeBar: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 10,
    paddingHorizontal: 16,
    marginHorizontal: 16,
    marginVertical: 6,
    backgroundColor: T.green,
    borderRadius: 20,
    ...T.shadows.sm,
  },
  timerSection: {
    flex: 1,
    alignItems: "flex-end",
  },
  elapsed: {
    color: "#fff",
    fontSize: 20,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
    letterSpacing: 1,
  },
  since: {
    color: "rgba(255,255,255,0.75)",
    fontSize: 11,
    marginTop: 1,
  },
  stopBtn: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 5,
    backgroundColor: "rgba(0,0,0,0.25)",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 14,
    marginRight: 8,
  },
  stopText: {
    color: "#fff",
    fontSize: 13,
    fontWeight: "700",
  },
  cancelBtn: {
    padding: 4,
  },

  alertRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    marginHorizontal: 20,
    marginBottom: 4,
    gap: 8,
  },
  alertInfo: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 4,
  },
  alertText: {
    color: T.textSecondary,
    fontSize: 12,
    fontWeight: "600",
  },
  approveChip: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.textMuted,
  },
  approveChipOn: {
    backgroundColor: T.green,
    borderColor: T.green,
  },
  approveText: {
    color: T.textSecondary,
    fontSize: 12,
    fontWeight: "600",
  },
});
