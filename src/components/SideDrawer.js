import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Dimensions,
  Pressable,
  Animated,
  Easing,
  I18nManager,
  PanResponder,
} from "react-native";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { darkTheme as T, themedStyles } from "../constants/theme.js";
import { calculateNetSalary } from "../utils/calculations.js";

const { width: SCREEN_WIDTH } = Dimensions.get("window");
const DRAWER_WIDTH = SCREEN_WIDTH * 0.78;

export default function SideDrawer({
  isOpen,
  onClose,
  onAction,
  config,
  shifts,
}) {
  // Open/close with React Native's own Animated (native driver) rather than
  // Reanimated layout animations: after the Expo 58 / Reanimated 4 upgrade
  // the entering/exiting animations looked wrong and the items stopped
  // receiving taps. The layer stays mounted until the slide-out finishes.
  const [mounted, setMounted] = useState(isOpen);
  const progress = useRef(new Animated.Value(isOpen ? 1 : 0)).current;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const animateTo = (toValue, done) =>
    Animated.timing(progress, {
      toValue,
      duration: toValue ? 280 : 240,
      easing: toValue ? Easing.out(Easing.cubic) : Easing.inOut(Easing.cubic),
      useNativeDriver: true,
    }).start(done);

  useEffect(() => {
    if (isOpen) setMounted(true);
    else if (mounted) animateTo(0, ({ finished }) => finished && setMounted(false));
  }, [isOpen]);

  // Start the slide-in only once the drawer is on screen; starting it in
  // the same pass that mounts it made the first frames jump.
  useEffect(() => {
    if (isOpen && mounted) animateTo(1);
  }, [isOpen, mounted]);

  // The drawer is pinned to the physical left edge (where the menu button
  // is) and slides out to the left. Transforms are never mirrored in RTL.
  const translateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [-DRAWER_WIDTH, 0],
  });

  // Tap anywhere outside the menu to close it; swipe left on the menu or
  // outside it to drag it closed (it follows the finger).
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: (e) => e.nativeEvent.pageX > DRAWER_WIDTH,
      onMoveShouldSetPanResponder: (_, g) =>
        Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onPanResponderMove: (_, g) =>
        progress.setValue(Math.max(0, Math.min(1, 1 + Math.min(0, g.dx) / DRAWER_WIDTH))),
      onPanResponderRelease: (_, g) => {
        const tap = Math.abs(g.dx) < 8 && Math.abs(g.dy) < 8;
        if (tap || g.dx < -DRAWER_WIDTH * 0.3 || g.vx < -0.5) onCloseRef.current?.();
        else animateTo(1);
      },
      onPanResponderTerminate: () => animateTo(1),
    }),
  ).current;

  const triggerHaptic = () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch (e) {}
  };

  const DrawerItem = ({ icon, label, action, color = T.text }) => (
    <TouchableOpacity
      style={styles.item}
      onPress={() => {
        triggerHaptic();
        onAction(action);
      }}
      activeOpacity={0.6}
    >
      <View style={[styles.iconWrapper, { backgroundColor: color + "15" }]}>
        <Ionicons name={icon} size={20} color={color} />
      </View>
      <Text style={[styles.itemLabel, { color: T.text }]}>{label}</Text>
      <Ionicons
        name="chevron-back"
        size={14}
        color={T.textMuted}
        style={{ marginLeft: "auto" }}
      />
    </TouchableOpacity>
  );

  return (
    // Above the bottom tab bar (zIndex 1000), which otherwise covered the
    // bottom of the menu.
    <View
      style={[StyleSheet.absoluteFill, styles.layer]}
      pointerEvents={isOpen ? "box-none" : "none"}
      {...(isOpen ? pan.panHandlers : {})}
    >
      {mounted && (
      <>
      {/* Backdrop */}
      <Animated.View style={[styles.backdrop, { opacity: progress }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
      </Animated.View>

      {/* Drawer Content */}
      <Animated.View
        style={[
          styles.drawer,
          I18nManager.isRTL ? { right: 0 } : { left: 0 },
          T.shadows.lg,
          { transform: [{ translateX }] },
        ]}
      >
        <BlurView
          intensity={95}
          tint={T.isDark ? "dark" : "light"}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />

        <LinearGradient
          colors={T.isDark ? [T.cardBg, T.cardBgElevated] : ["rgba(255,255,255,0.7)", "rgba(255,255,255,0.4)"]}
          style={styles.gradientOverlay}
        >
          <View style={styles.header}>
            <LinearGradient
              colors={T.gradients.accent}
              style={styles.profileCircle}
            >
              <Ionicons name="person" size={28} color="#fff" />
            </LinearGradient>
            <View style={styles.headerInfo}>
              <Text style={styles.username}>{config.userName || "משתמש"}</Text>
              <Text style={styles.subtitle}>ניהול שכר חכם</Text>
            </View>
          </View>

          {shifts &&
            (() => {
              const shiftsArray = Object.entries(shifts).map(
                ([date, data]) => ({
                  ...data,
                  date,
                }),
              );
              const stats = calculateNetSalary(shiftsArray, config);
              const goal = Number(config.monthlyGoal) || 0;
              const hasGoal = goal > 0;
              const progress = hasGoal ? Math.min(stats.net / goal, 1) : 0;
              const isReached = hasGoal && progress >= 1;
              return (
                <View style={[styles.progressArea, T.shadows.sm]}>
                  <View style={styles.goalRow}>
                    <Text style={styles.goalLabel}>התקדמות ליעד</Text>
                    <Text
                      style={[
                        styles.goalPercent,
                        { color: isReached ? T.green : T.accent },
                      ]}
                    >
                      {Math.round(progress * 100)}%
                    </Text>
                  </View>
                  <View style={styles.track}>
                    <LinearGradient
                      colors={
                        isReached ? T.gradients.green : T.gradients.accent
                      }
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 0 }}
                      style={[styles.bar, { width: `${progress * 100}%` }]}
                    />
                  </View>
                  <View style={styles.goalAmountRow}>
                    <Text style={styles.goalAmount}>
                      {hasGoal
                        ? `₪${Math.round(stats.net).toLocaleString()} / ₪${goal.toLocaleString()}`
                        : "לא הוגדר יעד"}
                    </Text>
                  </View>
                </View>
              );
            })()}

          <View style={styles.menuContent}>
            <Text style={styles.sectionTitle}>תפריט ראשי</Text>
            <DrawerItem
              icon="settings-outline"
              label="הגדרות פרופיל"
              action="settings"
              color={T.accent}
            />
            <DrawerItem
              icon="bar-chart-outline"
              label="סטטיסטיקה וגרפים"
              action="stats"
              color={T.accent}
            />
            <DrawerItem
              icon="document-text-outline"
              label="השוואת תלוש שכר"
              action="payslip"
              color={T.accent}
            />
            <DrawerItem
              icon="logo-whatsapp"
              label="שלח דוח ב-WhatsApp"
              action="whatsapp"
              color={T.green}
            />

            <View style={styles.divider} />

            <Text style={styles.sectionTitle}>נתונים</Text>
            <DrawerItem
              icon="cloud-upload-outline"
              label="גיבוי נתונים"
              action="backup"
              color={T.purple}
            />
            <DrawerItem
              icon="trash-outline"
              label="איפוס נתוני חודש"
              action="reset"
              color={T.red}
            />

            <View style={styles.divider} />

            <Text style={styles.sectionTitle}>אודות</Text>
            <DrawerItem
              icon="information-circle-outline"
              label="מידע על האפליקציה"
              action="info"
              color={T.textSecondary}
            />
          </View>

          <View style={styles.footer}>
            <Text style={styles.footerText}>SalaryApp Premium v1.2.0</Text>
          </View>
        </LinearGradient>
      </Animated.View>
      </>
      )}
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  layer: {
    zIndex: 2000,
    elevation: 20,
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.4)",
  },
  drawer: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: DRAWER_WIDTH,
    backgroundColor: "transparent",
    borderTopRightRadius: T.radiusXl,
    borderBottomRightRadius: T.radiusXl,
    overflow: "hidden",
    borderRightWidth: 1,
    borderRightColor: T.glassBorder,
  },
  gradientOverlay: {
    flex: 1,
    paddingTop: 60,
  },
  header: {
    flexDirection: "row-reverse",
    alignItems: "center",
    paddingHorizontal: 20,
    marginBottom: 32,
    gap: 14,
  },
  profileCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    justifyContent: "center",
    alignItems: "center",
    ...T.shadows.md,
  },
  headerInfo: {
    alignItems: "flex-end",
  },
  username: {
    color: T.text,
    fontSize: 19,
    fontWeight: "800",
  },
  subtitle: {
    color: T.textMuted,
    fontSize: 12,
    fontWeight: "500",
  },
  progressArea: {
    marginHorizontal: 16,
    marginBottom: 8,
    backgroundColor: T.glassBg,
    borderRadius: T.radiusLg,
    padding: 16,
    borderWidth: 1,
    borderColor: T.glassBorder,
  },
  goalRow: {
    flexDirection: "row-reverse",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  goalLabel: {
    color: T.text,
    fontSize: 13,
    fontWeight: "700",
  },
  goalPercent: {
    fontSize: 13,
    fontWeight: "800",
  },
  track: {
    height: 10,
    backgroundColor: T.tintStrong,
    borderRadius: 5,
    overflow: "hidden",
  },
  bar: {
    height: "100%",
    borderRadius: 5,
  },
  goalAmountRow: {
    flexDirection: "row-reverse",
    justifyContent: "center",
    marginTop: 8,
  },
  goalAmount: {
    color: T.textSecondary,
    fontSize: 11,
    fontWeight: "600",
  },
  menuContent: {
    flex: 1,
    paddingHorizontal: 12,
  },
  sectionTitle: {
    color: T.textMuted,
    fontSize: 11,
    fontWeight: "700",
    textTransform: "uppercase",
    marginRight: 12,
    marginBottom: 12,
    marginTop: 18,
    textAlign: "right",
    letterSpacing: 1,
  },
  item: {
    flexDirection: "row-reverse",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: T.radiusLg,
    gap: 14,
    marginBottom: 4,
  },
  iconWrapper: {
    width: 38,
    height: 38,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
  },
  itemLabel: {
    fontSize: 15,
    fontWeight: "600",
  },
  divider: {
    height: 1,
    backgroundColor: T.tintStrong,
    marginVertical: 18,
    marginHorizontal: 16,
  },
  footer: {
    padding: 24,
    borderTopWidth: 1,
    borderTopColor: T.tintStrong,
    alignItems: "center",
  },
  footerText: {
    color: T.textMuted,
    fontSize: 10,
    fontWeight: "600",
  },
}));
