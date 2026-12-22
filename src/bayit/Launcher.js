/**
 * The home screen of בית (Bayit), the main app: every app it runs, as
 * tiles. Salary is the first app; the apps the user built follow.
 *
 * Tap a tile to open the app. Long-press a tile for its menu: add it to
 * the phone's home screen, or have Bayit open straight into it at launch
 * (fullConfig.startApp), or go back to opening on this screen.
 */
import React from "react";
import { View, ScrollView, TouchableOpacity, StyleSheet, Alert, Image, Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import Text from "../shared/i18n/Text";
import Ionicons from "../shared/i18n/Ionicons";
import { darkTheme as T, themedStyles } from "../shared/theme.js";
import { t, appName } from "../shared/i18n";
import { SALARY_ICON_URI } from "../apps/salary/salaryIcon.js";
import { canPinAppWidget, pinAppWidget } from "../shared/widgetBridge.js";

/** The app id of the salary app, for fullConfig.startApp. */
export const SALARY_APP_ID = "salary";

const tap = () => {
  try {
    Haptics.selectionAsync();
  } catch (e) {
    // no haptics (web)
  }
};

function Tile({ label, sub, badge, count, isStart, onPress, onLongPress, children, testID }) {
  return (
    <TouchableOpacity
      style={styles.tile}
      activeOpacity={0.7}
      onPress={() => {
        tap();
        onPress();
      }}
      onLongPress={onLongPress}
      delayLongPress={400}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
    >
      <View style={styles.iconWrap}>
        {children}
        {badge ? <View style={styles.badge} /> : null}
        {/* The app's own number (api.badge.set), like a phone app's red badge. */}
        {count > 0 ? (
          <View style={styles.count} accessibilityLabel={String(count)}>
            <Text style={styles.countText} numberOfLines={1}>
              {count > 99 ? "99+" : String(count)}
            </Text>
          </View>
        ) : null}
        {isStart ? (
          <View style={styles.startMark}>
            <Ionicons name="flash" size={11} color="#fff" />
          </View>
        ) : null}
      </View>
      <Text style={styles.tileLabel} numberOfLines={1}>
        {label}
      </Text>
      {sub ? (
        <Text style={styles.tileSub} numberOfLines={1}>
          {sub}
        </Text>
      ) : null}
    </TouchableOpacity>
  );
}

export default function Launcher({
  apps = [],
  startApp,
  salaryNote,
  clockedIn,
  onOpenSalary,
  onOpenApp,
  onManageApps,
  onOpenSettings,
  onSetStartApp,
  onAddToHome,
  ipaApps = [],
  onOpenIpaApp,
  onIpaMore,
  openCount = 0,
  onOpenSwitcher,
}) {
  const insets = useSafeAreaInsets();

  // Long-press: the tile's menu. Add it to the phone's home screen, or
  // open it (or stop opening it) when Bayit starts.
  // An app's own home screen widget (every app has one: an app that
  // didn't make its own gets its icon and name). On Android the launcher adds it already
  // showing this app; on iPhone it is in the phone's widget list.
  const addWidget = (id, name) => {
    if (canPinAppWidget() && pinAppWidget(id)) return;
    Alert.alert(
      t("ווידג׳ט של {0}", name),
      Platform.OS === "ios"
        ? t("לוחצים לחיצה ארוכה על מסך הבית ← עריכה ← הוספת ווידג׳ט ← {0}. שם מופיע \"{1}\", או \"אפליקציות בית\" ובוחרים בו את {1}.", appName(), name)
        : t("לוחצים לחיצה ארוכה על מסך הבית ← ווידג׳טים ← {0} ← \"אפליקציות בית\", ובוחרים את {1}.", appName(), name),
    );
  };

  const showMenu = (id, name, hasWidget) => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch (e) {
      // no haptics (web)
    }
    const isStart = startApp === id;
    Alert.alert(
      name,
      isStart ? t("האפליקציה {0} נפתחת עכשיו ישר כש{1} נפתח.", name, appName()) : undefined,
      [
        { text: t("הוספה למסך הבית"), onPress: () => onAddToHome?.(id) },
        ...(hasWidget ? [{ text: t("הוספת ווידג׳ט"), onPress: () => addWidget(id, name) }] : []),
        isStart
          ? { text: t("לפתוח במסך הבית"), onPress: () => onSetStartApp(null) }
          : { text: t("לפתוח ישר כש{0} נפתח", appName()), onPress: () => onSetStartApp(id) },
        { text: t("ביטול"), style: "cancel" },
      ],
    );
  };

  return (
    <View
      style={[StyleSheet.absoluteFill, styles.root, { paddingTop: insets.top }]}
      testID="bayit-home"
    >
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{appName()}</Text>
          <Text style={styles.subtitle}>{t("כל האפליקציות שלך במקום אחד")}</Text>
        </View>
        {/* The apps open now (OpenApps.js): switch between them or close them. */}
        {onOpenSwitcher ? (
          <TouchableOpacity
            onPress={() => {
              tap();
              onOpenSwitcher();
            }}
            hitSlop={10}
            style={[styles.headerBtn, { marginHorizontal: 10 }]}
            accessibilityLabel={t("אפליקציות פתוחות")}
            testID="bayit-open-apps"
          >
            <Ionicons name="albums-outline" size={21} color={T.text} />
            {openCount > 0 ? (
              <View style={styles.openCount}>
                <Text style={styles.countText}>{String(openCount)}</Text>
              </View>
            ) : null}
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          onPress={onOpenSettings}
          hitSlop={10}
          style={styles.headerBtn}
          accessibilityLabel={t("הגדרות")}
        >
          <Ionicons name="settings-outline" size={22} color={T.text} />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={[styles.grid, { paddingBottom: insets.bottom + 32 }]}>
        <Tile
          label={t("שכר")}
          sub={salaryNote}
          badge={clockedIn}
          isStart={startApp === SALARY_APP_ID}
          onPress={onOpenSalary}
          onLongPress={() => showMenu(SALARY_APP_ID, t("שכר"), true)}
          testID="bayit-tile-salary"
        >
          {/* The salary app's own icon (bundled with it, src/apps/salary/assets). */}
          <View style={[styles.icon, styles.imageIcon]}>
            <Image source={{ uri: SALARY_ICON_URI }} style={styles.iconImage} accessibilityIgnoresInvertColors />
          </View>
        </Tile>

        {apps.map((app) => (
          <Tile
            key={app.id}
            label={app.name || t("אפליקציה")}
            isStart={startApp === app.id}
            count={app.badge || 0}
            onPress={() => onOpenApp(app.id)}
            onLongPress={() => showMenu(app.id, app.name || t("אפליקציה"), true)}
          >
            <View style={[styles.icon, { backgroundColor: app.color || T.accent }]}>
              <Text style={styles.emoji}>{app.emoji || "📱"}</Text>
            </View>
          </Tile>
        ))}

        {/* iPhone apps from .ipa files (IpaApps.js). */}
        {ipaApps.map((app) => (
          <Tile
            key={`ipa-${app.id}`}
            label={app.name || t("אפליקציה")}
            onPress={() => onOpenIpaApp?.(app)}
            onLongPress={() => {
              try {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              } catch (e) {
                // no haptics (web)
              }
              Alert.alert(app.name, undefined, [
                { text: t("הוספה למסך הבית"), onPress: () => onAddToHome?.(`ipa-${app.id}`) },
                { text: t("קבצים, פרטים ועוד"), onPress: () => onIpaMore?.(app) },
                { text: t("ביטול"), style: "cancel" },
              ]);
            }}
            testID={`bayit-tile-ipa-${app.id}`}
          >
            {app.icon && app.iconUri ? (
              <View style={[styles.icon, styles.imageIcon]}>
                <Image source={{ uri: app.iconUri }} style={styles.iconImage} accessibilityIgnoresInvertColors />
              </View>
            ) : (
              <View style={[styles.icon, { backgroundColor: "#111" }]}>
                <Ionicons name="logo-apple" size={30} color="#fff" />
              </View>
            )}
          </Tile>
        ))}

        <Tile label={t("האפליקציות שלי")} sub={t("חדשה או עריכה")} onPress={onManageApps}>
          <View style={[styles.icon, styles.addIcon]}>
            <Ionicons name="add" size={32} color={T.accent} />
          </View>
        </Tile>
      </ScrollView>

    </View>
  );
}

const styles = themedStyles(() =>
  StyleSheet.create({
    // Above the salary app's tab bar (zIndex 1000), below an open app (1500).
    root: { backgroundColor: T.bg, zIndex: 1400, elevation: 14 },
    // Hebrew is the base layout (right to left); themedStyles mirrors it for English.
    header: {
      flexDirection: "row-reverse",
      alignItems: "center",
      paddingHorizontal: 24,
      paddingTop: 20,
      paddingBottom: 12,
    },
    title: { color: T.text, fontSize: 34, fontWeight: "900", letterSpacing: -0.5 },
    subtitle: { color: T.textSecondary, fontSize: 14, marginTop: 2 },
    headerBtn: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: T.cardBg,
      ...T.shadows.sm,
    },
    grid: {
      flexDirection: "row-reverse",
      flexWrap: "wrap",
      paddingHorizontal: 12,
      paddingTop: 12,
    },
    tile: { width: "33.33%", alignItems: "center", paddingVertical: 12, paddingHorizontal: 4 },
    iconWrap: { width: 72, height: 72 },
    icon: {
      width: 72,
      height: 72,
      borderRadius: 18,
      alignItems: "center",
      justifyContent: "center",
      ...T.shadows.md,
    },
    imageIcon: { backgroundColor: "#0B1E3F" },
    iconImage: { width: 72, height: 72, borderRadius: 18 },
    addIcon: {
      backgroundColor: T.cardBg,
      borderWidth: 1.5,
      borderColor: T.border,
      borderStyle: "dashed",
      shadowOpacity: 0,
      elevation: 0,
    },
    emoji: { fontSize: 36 },
    badge: {
      position: "absolute",
      top: -3,
      right: -3,
      width: 16,
      height: 16,
      borderRadius: 8,
      backgroundColor: T.green,
      borderWidth: 2,
      borderColor: T.bg,
    },
    count: {
      position: "absolute",
      top: -6,
      left: -6,
      minWidth: 22,
      height: 22,
      borderRadius: 11,
      paddingHorizontal: 5,
      backgroundColor: "#FF3B30",
      borderWidth: 2,
      borderColor: T.bg,
      alignItems: "center",
      justifyContent: "center",
    },
    countText: { color: "#fff", fontSize: 12, fontWeight: "800" },
    openCount: {
      position: "absolute",
      top: -4,
      right: -4,
      minWidth: 18,
      height: 18,
      borderRadius: 9,
      paddingHorizontal: 4,
      backgroundColor: T.accent,
      alignItems: "center",
      justifyContent: "center",
    },
    startMark: {
      position: "absolute",
      bottom: -3,
      left: -3,
      width: 20,
      height: 20,
      borderRadius: 10,
      backgroundColor: T.orange,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 2,
      borderColor: T.bg,
    },
    tileLabel: { color: T.text, fontSize: 14, fontWeight: "600", marginTop: 8 },
    tileSub: { color: T.textSecondary, fontSize: 12, marginTop: 1 },
  }),
);
