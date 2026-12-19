import React from "react";
import {
  View,
  StyleSheet,
  TouchableOpacity,
  Dimensions,
  Platform,
} from "react-native";
import Text from "../i18n/Text";
import GlassSurface from "./common/GlassSurface.js";
import Ionicons from "../i18n/Ionicons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { darkTheme as T, themedStyles } from "../constants/theme.js";

const { width } = Dimensions.get("window");

/**
 * The tab bar. `tabs` are the pages shown as tabs, in order, from the UI
 * engine's layout: [{ id, tabLabel, icon, activeIcon }].
 */
export default function BottomTabs({ viewMode, setViewMode, tabs = [] }) {
  const insets = useSafeAreaInsets();
  const bottomMargin = Platform.OS === "ios" ? insets.bottom || 20 : 20;

  const visibleTabs = tabs.map((t) => ({
    mode: t.id,
    label: t.tabLabel || t.title || t.id,
    icon: t.icon || "ellipse-outline",
    activeIcon: t.activeIcon || t.icon || "ellipse",
  }));

  const handlePress = (mode) => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch (e) {}
    setViewMode(mode);
  };

  return (
    <View style={[styles.wrapper, { bottom: bottomMargin }]}>
      <GlassSurface interactive style={styles.container}>
        {visibleTabs.map((tab) => {
          const active = viewMode === tab.mode;
          return (
            <TouchableOpacity
              key={tab.mode}
              style={styles.tab}
              onPress={() => handlePress(tab.mode)}
              activeOpacity={0.6}
            >
              <View
                style={[
                  styles.iconContainer,
                  active && styles.activeIconContainer,
                ]}
              >
                <Ionicons
                  name={active ? tab.activeIcon : tab.icon}
                  size={22}
                  color={active ? T.accent : T.textSecondary}
                />
              </View>
              <Text style={[styles.label, active && styles.activeLabel]}>
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </GlassSurface>
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  wrapper: {
    position: "absolute",
    left: 20,
    right: 20,
    alignItems: "center",
    zIndex: 1000,
  },
  container: {
    flexDirection: "row-reverse",
    width: "100%",
    backgroundColor: T.barBg,
    borderRadius: 30,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: T.glassBorder,
    justifyContent: "space-between",
    alignItems: "center",
    ...Platform.select({
      ios: {
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.1,
        shadowRadius: 15,
      },
      android: {
        elevation: 10,
      },
    }),
  },
  tab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  iconContainer: {
    width: 40,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
  },
  activeIconContainer: {
    backgroundColor: "rgba(62, 142, 208, 0.1)",
  },
  label: {
    fontSize: 10,
    fontWeight: "600",
    color: T.textSecondary,
  },
  activeLabel: {
    color: T.accent,
    fontWeight: "800",
  },
}));
