import React, { useEffect, useRef, useState } from "react";
import {
  View,
  StyleSheet,
  TouchableOpacity,
  Dimensions,
  Animated,
  Easing,
  PanResponder,
  ScrollView,
} from "react-native";
import Text from "../../../shared/i18n/Text";
import GlassSurface, { useLiquidGlass } from "../../../shared/components/GlassSurface.js";
import { LinearGradient } from "expo-linear-gradient";
import Ionicons from "../../../shared/i18n/Ionicons";
import * as Haptics from "expo-haptics";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { darkTheme as T, themedStyles } from "../../../shared/theme.js";
import { calculateNetSalary } from "../utils/calculations.js";
import { monthKeyOf } from "../utils/bonuses.js";
import { formatMonthLabel } from "../utils/shiftFilters.js";
import { describeLastBackup, LAST_BACKUP_KEY } from "../utils/backup.js";
import appJson from "../../../../app.json";
import { t, isRTL } from "../../../shared/i18n";

const { width: SCREEN_WIDTH } = Dimensions.get("window");
const DRAWER_WIDTH = SCREEN_WIDTH * 0.78;

export default function SideDrawer({
  isOpen,
  onClose,
  onAction,
  config,
  monthShifts,
  displayDate,
  jobs = [],
  activeJobId,
  onSelectJob,
}) {
  // Open/close with React Native's own Animated (native driver) rather than
  // Reanimated layout animations: after the Expo 58 / Reanimated 4 upgrade
  // the entering/exiting animations looked wrong and the items stopped
  // receiving taps. The layer stays mounted until the slide-out finishes.
  const [mounted, setMounted] = useState(isOpen);
  const glass = useLiquidGlass();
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

  // The drawer is pinned to the edge where the menu button is: the left
  // in Hebrew, the right in English (the layout is mirrored), and slides
  // out over that edge. `side` is 1 for a left drawer, -1 for a right one.
  const side = isRTL() ? 1 : -1;
  const translateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [-DRAWER_WIDTH * side, 0],
  });
  // Read at touch time: the language can change while this stays mounted.
  const outside = (x) => (isRTL() ? x > DRAWER_WIDTH : x < SCREEN_WIDTH - DRAWER_WIDTH);
  const towardEdge = (g) => (isRTL() ? 1 : -1) * g.dx;

  // Tap anywhere outside the menu to close it; swipe left on the menu or
  // outside it to drag it closed (it follows the finger).
  const pan = useRef(
    PanResponder.create({
      // A touch that starts beside the menu belongs to the menu layer, in
      // the capture phase so nothing underneath can take it; on release a
      // tap closes the menu.
      onStartShouldSetPanResponder: (e) => outside(e.nativeEvent.pageX),
      onStartShouldSetPanResponderCapture: (e) => outside(e.nativeEvent.pageX),
      onPanResponderTerminationRequest: () => false,
      onMoveShouldSetPanResponder: (_, g) =>
        Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      // Claim sideways drags before the menu's scroll view and rows can.
      onMoveShouldSetPanResponderCapture: (_, g) =>
        Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onPanResponderMove: (_, g) =>
        progress.setValue(Math.max(0, Math.min(1, 1 + Math.min(0, towardEdge(g)) / DRAWER_WIDTH))),
      onPanResponderRelease: (_, g) => {
        const tap = Math.abs(g.dx) < 8 && Math.abs(g.dy) < 8;
        const vx = (isRTL() ? 1 : -1) * g.vx;
        if (tap || towardEdge(g) < -DRAWER_WIDTH * 0.3 || vx < -0.5) onCloseRef.current?.();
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

  // Job list under the header, opened from the job chip.
  const [jobsOpen, setJobsOpen] = useState(false);
  const [lastBackupAt, setLastBackupAt] = useState(null);
  useEffect(() => {
    if (!isOpen) {
      setJobsOpen(false);
      return;
    }
    AsyncStorage.getItem(LAST_BACKUP_KEY)
      .then((v) => setLastBackupAt(Number(v) || null))
      .catch(() => {});
  }, [isOpen]);

  const act = (action) => {
    triggerHaptic();
    onAction(action);
  };

  const activeJob = jobs.find((j) => j.id === activeJobId);
  const multiJob = jobs.length > 1;

  const month = displayDate || new Date();
  const stats = calculateNetSalary(monthShifts || [], config, monthKeyOf(month));
  const net = Math.round(stats.net || 0);
  const goal = Number(config.monthlyGoal) || 0;
  const hasGoal = goal > 0;
  const ratio = hasGoal ? Math.min(net / goal, 1) : 0;
  const isReached = hasGoal && ratio >= 1;

  const Row = ({ icon, color, tint, label, hint, action, last }) => (
    <TouchableOpacity
      style={[styles.row, !last && styles.rowBorder]}
      onPress={() => act(action)}
      activeOpacity={0.6}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <View style={[styles.rowIcon, { backgroundColor: tint }]}>
        <Ionicons name={icon} size={18} color={color} />
      </View>
      <View style={styles.rowText}>
        <Text style={styles.rowLabel}>{label}</Text>
        {hint ? <Text style={styles.rowHint}>{hint}</Text> : null}
      </View>
      <Ionicons name="chevron-back" size={14} color={T.disabled} />
    </TouchableOpacity>
  );

  const Group = ({ title, children }) => (
    <>
      <Text style={styles.groupTitle}>{title}</Text>
      <View style={[styles.group, T.shadows.sm]}>{children}</View>
    </>
  );

  return (
    // Above the bottom tab bar (zIndex 1000), which otherwise covered the
    // bottom of the menu.
    <View
      style={[StyleSheet.absoluteFill, styles.layer]}
      // The layer itself takes touches beside the menu: on the phone the
      // backdrop got no height, so those taps reached the screen behind.
      // Kept as a real native view so it is never flattened away.
      pointerEvents={isOpen ? "auto" : "none"}
      collapsable={false}
      {...(isOpen ? pan.panHandlers : {})}
    >
      {mounted && (
      <>
      {/* Backdrop */}
      {/* Dim only; taps beside the menu are handled by the layer above. */}
      <Animated.View
        pointerEvents="none"
        style={[styles.backdrop, { opacity: progress }]}
      />

      {/* Drawer Content */}
      <Animated.View
        style={[
          styles.drawer,
          isRTL() ? { left: 0 } : { right: 0 },
          T.shadows.lg,
          { transform: [{ translateX }] },
        ]}
      >
        <GlassSurface
          intensity={95}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />

        <View style={[styles.inner, glass && styles.innerGlass]}>
          <ScrollView
            contentContainerStyle={styles.scroll}
            showsVerticalScrollIndicator={false}
          >
            {/* Name and the job on screen; the chip switches jobs. */}
            <View style={styles.header}>
              <LinearGradient
                colors={T.gradients.accent}
                style={styles.avatar}
              >
                <Ionicons name="person" size={24} color="#fff" />
              </LinearGradient>
              <View style={styles.headerInfo}>
                <Text style={styles.username} numberOfLines={1}>
                  {config.userName || t("משתמש")}
                </Text>
                {activeJob ? (
                  <TouchableOpacity
                    style={styles.jobChip}
                    disabled={!multiJob}
                    onPress={() => {
                      triggerHaptic();
                      setJobsOpen((o) => !o);
                    }}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityLabel={t("עבודה: {0}{1}", activeJob.name, multiJob ? ", החלפת עבודה" : "")}
                  >
                    <Ionicons name="briefcase" size={12} color={T.accentDark} />
                    <Text style={styles.jobChipText} numberOfLines={1}>
                      {activeJob.name}
                    </Text>
                    {multiJob && (
                      <Ionicons
                        name={jobsOpen ? "chevron-up" : "chevron-down"}
                        size={12}
                        color={T.accentDark}
                      />
                    )}
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>

            {jobsOpen && (
              <View style={[styles.group, styles.jobList, T.shadows.sm]}>
                {jobs.map((job, i) => {
                  const active = job.id === activeJobId;
                  return (
                    <TouchableOpacity
                      key={job.id}
                      style={[styles.jobRow, i < jobs.length - 1 && styles.rowBorder]}
                      activeOpacity={0.6}
                      onPress={() => {
                        triggerHaptic();
                        setJobsOpen(false);
                        if (!active) onSelectJob?.(job.id);
                      }}
                    >
                      <Text style={[styles.jobRowText, active && styles.jobRowActive]}>
                        {job.name}
                      </Text>
                      {active && <Ionicons name="checkmark" size={16} color={T.accent} />}
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}

            {/* This month at a glance; opens the monthly screen. */}
            <TouchableOpacity
              style={[styles.monthCard, T.shadows.sm]}
              activeOpacity={0.8}
              onPress={() => act("month")}
              accessibilityRole="button"
              accessibilityLabel={t("לסיכום החודש")}
            >
              <View style={styles.monthTop}>
                <Text style={styles.monthLabel}>
                  {formatMonthLabel(month.getMonth(), month.getFullYear())}{t(" · נטו משוער")}
                </Text>
                <View style={styles.monthLink}>
                  <Text style={styles.monthLinkText}>{t("לסיכום החודש")}</Text>
                  <Ionicons name="chevron-back" size={12} color={T.accent} />
                </View>
              </View>
              <Text style={styles.monthNet}>₪{net.toLocaleString()}</Text>
              {hasGoal ? (
                <>
                  <View style={styles.track}>
                    <LinearGradient
                      colors={isReached ? T.gradients.green : T.gradients.accent}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 0 }}
                      style={[styles.bar, { width: `${ratio * 100}%` }]}
                    />
                  </View>
                  <View style={styles.goalRow}>
                    <Text style={[styles.goalText, isReached && { color: T.green }]}>
                      {Math.round(ratio * 100)}{t("% מהיעד")}
                    </Text>
                    <Text style={styles.goalText}>{t("יעד ₪")}{goal.toLocaleString()}</Text>
                  </View>
                </>
              ) : (
                <Text style={styles.goalText}>{t("לא הוגדר יעד חודשי")}</Text>
              )}
            </TouchableOpacity>

            <Group title={t("החודש")}>
              <Row
                icon="document-text-outline"
                color={T.accent}
                tint={T.accentLight}
                label={t("השוואה לתלוש")}
                hint={t("בדיקה מול התלוש שקיבלת")}
                action="payslip"
              />
              <Row
                icon="logo-whatsapp"
                color={T.green}
                tint={T.greenLight}
                label={t("שליחת דוח ב-WhatsApp")}
                hint={t("משמרות וסיכום שכר")}
                action="whatsapp"
                last
              />
            </Group>

            {/* Each opens the settings at that part. */}
            <Group title={t("הגדרות")}>
              <Row
                icon="person-circle-outline"
                color={T.accent}
                tint={T.accentLight}
                label={t("פרופיל ומשרות")}
                action="settings:profile"
              />
              <Row
                icon="cash-outline"
                color={T.orange}
                tint={T.orangeLight}
                label={t("שכר ושעות נוספות")}
                action="settings:salary"
              />
              <Row
                icon="notifications-outline"
                color={T.purple}
                tint={T.purpleLight}
                label={t("התראות")}
                action="settings:notifications"
              />
              <Row
                icon="color-wand-outline"
                color={T.green}
                tint={T.greenLight}
                label={t("עריכת המסכים")}
                action="editLayout"
              />
              <Row
                icon="apps-outline"
                color={T.accent}
                tint={T.accentLight}
                label={t("האפליקציות שלי")}
                action="miniApps"
              />
              <Row
                icon="grid-outline"
                color={T.textSecondary}
                tint={T.tintStrong}
                label={t("תצוגה ונתונים")}
                action="settings:display"
                last
              />
            </Group>

            <Group title={t("נתונים")}>
              <Row
                icon="cloud-upload-outline"
                color={T.purple}
                tint={T.purpleLight}
                label={t("גיבוי עכשיו")}
                hint={describeLastBackup(lastBackupAt)}
                action="backup"
              />
              <Row
                icon="cloud-download-outline"
                color={T.purple}
                tint={T.purpleLight}
                label={t("שחזור מגיבוי")}
                action="restore"
                last
              />
            </Group>
          </ScrollView>

          {/* Reset sits apart from backup, at the bottom. */}
          <View style={styles.footer}>
            <TouchableOpacity
              style={styles.footerBtn}
              onPress={() => act("info")}
              activeOpacity={0.6}
            >
              <Ionicons name="information-circle-outline" size={16} color={T.textSecondary} />
              <Text style={styles.footerText}>{t("אודות · v")}{appJson.expo.version}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.footerBtn}
              onPress={() => act("reset")}
              activeOpacity={0.6}
            >
              <Ionicons name="trash-outline" size={15} color={T.red} />
              <Text style={[styles.footerText, { color: T.red }]}>{t("איפוס החודש")}</Text>
            </TouchableOpacity>
          </View>
        </View>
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
    // Explicit size: absoluteFillObject left it 0 high on the phone.
    position: "absolute",
    top: 0,
    left: 0,
    width: "100%",
    height: "100%",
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
  // Over Liquid Glass only a light wash, so the glass shows through.
  innerGlass: {
    backgroundColor: T.isDark ? "rgba(15,20,25,0.35)" : "rgba(241,244,247,0.3)",
  },
  inner: {
    flex: 1,
    backgroundColor: T.isDark ? "rgba(15,20,25,0.92)" : "rgba(241,244,247,0.86)",
  },
  scroll: {
    paddingTop: 60,
    paddingHorizontal: 12,
    paddingBottom: 12,
  },
  header: {
    flexDirection: "row-reverse",
    alignItems: "center",
    paddingHorizontal: 6,
    marginBottom: 16,
    gap: 12,
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    justifyContent: "center",
    alignItems: "center",
  },
  headerInfo: {
    flex: 1,
    alignItems: "flex-end",
  },
  username: {
    color: T.text,
    fontSize: 17,
    fontWeight: "800",
  },
  jobChip: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 4,
    marginTop: 4,
    backgroundColor: T.accentLight,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
    maxWidth: "100%",
  },
  jobChipText: {
    color: T.accentDark,
    fontSize: 12,
    fontWeight: "700",
    flexShrink: 1,
  },
  jobList: {
    marginTop: -6,
    marginBottom: 12,
  },
  jobRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 11,
    paddingHorizontal: 14,
  },
  jobRowText: {
    color: T.text,
    fontSize: 14,
    fontWeight: "600",
  },
  jobRowActive: {
    color: T.accent,
    fontWeight: "800",
  },
  monthCard: {
    backgroundColor: T.cardBg,
    borderRadius: T.radiusLg,
    padding: 14,
    marginBottom: 4,
  },
  monthTop: {
    flexDirection: "row-reverse",
    justifyContent: "space-between",
    alignItems: "center",
  },
  monthLabel: {
    color: T.textSecondary,
    fontSize: 12,
    fontWeight: "600",
    flexShrink: 1,
    textAlign: "right",
  },
  monthLink: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 2,
  },
  monthLinkText: {
    color: T.accent,
    fontSize: 12,
    fontWeight: "700",
  },
  monthNet: {
    color: T.text,
    fontSize: 24,
    fontWeight: "800",
    textAlign: "right",
    marginTop: 2,
    marginBottom: 10,
  },
  track: {
    height: 8,
    backgroundColor: T.tintStrong,
    borderRadius: 4,
    overflow: "hidden",
    flexDirection: "row-reverse",
  },
  bar: {
    height: "100%",
    borderRadius: 4,
  },
  goalRow: {
    flexDirection: "row-reverse",
    justifyContent: "space-between",
    marginTop: 6,
  },
  goalText: {
    color: T.textSecondary,
    fontSize: 11,
    fontWeight: "600",
    textAlign: "right",
  },
  groupTitle: {
    color: T.textMuted,
    fontSize: 12,
    fontWeight: "700",
    textAlign: "right",
    marginTop: 16,
    marginBottom: 6,
    marginHorizontal: 10,
  },
  group: {
    backgroundColor: T.cardBg,
    borderRadius: T.radiusLg,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row-reverse",
    alignItems: "center",
    paddingVertical: 10,
    paddingHorizontal: 12,
    gap: 12,
    minHeight: 50,
  },
  rowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: T.divider,
  },
  rowIcon: {
    width: 32,
    height: 32,
    borderRadius: 9,
    justifyContent: "center",
    alignItems: "center",
  },
  rowText: {
    flex: 1,
    alignItems: "flex-end",
  },
  rowLabel: {
    color: T.text,
    fontSize: 15,
    fontWeight: "600",
    textAlign: "right",
  },
  rowHint: {
    color: T.textMuted,
    fontSize: 11,
    marginTop: 1,
    textAlign: "right",
  },
  footer: {
    flexDirection: "row-reverse",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 34,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: T.divider,
  },
  footerBtn: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 5,
    paddingVertical: 6,
  },
  footerText: {
    color: T.textSecondary,
    fontSize: 12,
    fontWeight: "700",
  },
}));
