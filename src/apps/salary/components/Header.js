import React from "react";
import { View, StyleSheet, TouchableOpacity } from "react-native";
import Text from "../../../shared/i18n/Text";
import * as Haptics from "expo-haptics";
import Ionicons from "../../../shared/i18n/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import { BlurView } from "expo-blur";
import { darkTheme as T, themedStyles } from "../../../shared/theme.js";
import { t } from "../../../shared/i18n";

export default function Header({ viewMode, title, setViewMode, onOpenMenu, onHome, onHomeLongPress }) {
  // The page's title from the UI engine's layout; the fixed titles stay as
  // a fallback.
  const getTitle = () => {
    if (title) return title;
    if (viewMode === "calendar") return t("שעות עבודה");
    if (viewMode === "list") return t("שעות");
    if (viewMode === "stats") return t("השכר שלי");
    if (viewMode === "yearly") return t("גרף שנתי");
    return t("השכר שלי");
  };

  const triggerHaptic = () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch (e) {
      // ignore
    }
  };

  return (
    <View style={styles.safeArea}>
      <BlurView
        intensity={T.glassIntensity}
        tint={T.isDark ? "dark" : "light"}
        style={styles.blurContainer}
      >
        <LinearGradient
          colors={T.gradients.accent}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.topRow}
        >
          <TouchableOpacity
            onPress={() => {
              triggerHaptic();
              onOpenMenu?.();
            }}
            style={styles.settingsBtn}
            activeOpacity={0.6}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="menu-outline" size={26} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.title}>{getTitle()}</Text>
          {onHome ? (
            <TouchableOpacity
              onPress={() => {
                triggerHaptic();
                onHome();
              }}
              // בית's open apps switcher.
              onLongPress={onHomeLongPress}
              delayLongPress={350}
              style={styles.settingsBtn}
              activeOpacity={0.6}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel={t("חזרה לבית")}
            >
              <Ionicons name="home-outline" size={24} color="#fff" />
            </TouchableOpacity>
          ) : (
            <View style={styles.rightSpacer} />
          )}
        </LinearGradient>
      </BlurView>
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  safeArea: {
    backgroundColor: T.bg,
  },
  blurContainer: {
    overflow: "hidden",
    borderBottomWidth: 1,
    borderBottomColor: T.tintStrong,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  title: {
    color: "#fff",
    fontSize: 20,
    fontWeight: "900",
    letterSpacing: -0.5,
  },
  settingsBtn: {
    padding: 10,
  },
  rightSpacer: {
    width: 32,
    alignItems: "center",
  },
}));
