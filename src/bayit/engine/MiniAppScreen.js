/**
 * A mini app, open full screen: its own header, pages and tabs, drawn by
 * the engine like the main app. Opened from the mini apps list or from its
 * home screen icon (salarypro://app?id=...).
 *
 * Its blocks see the same live values as the app, plus `store.<key>` (the
 * mini app's own data), and its scripts get api.store and api.require for
 * its code modules. goToPage stays inside the mini app.
 */
import React, { useEffect, useMemo, useRef } from "react";
import { View, TouchableOpacity, StyleSheet, PanResponder, Animated, Easing, BackHandler } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Text from "../../shared/i18n/Text";
import Ionicons from "../../shared/i18n/Ionicons";
import BottomTabs from "../../shared/components/BottomTabs.js";
import FloatingButton from "../../shared/components/FloatingButton.js";
import { EngineContext, PageView } from "./Renderer.js";
import { miniAppTabs } from "./miniApps.js";
import { TabBarContext } from "./blocks/basic.js";
import { appBack } from "./blocks/reactApp.js";
import { darkTheme as T, flip } from "../../shared/theme.js";
import { t } from "../../shared/i18n";

export function useMiniAppEngine({ engine, app, layout, store, onSaveStore, onSetPermission, onClose, pageId, setPageId }) {
  // Kept current during render (not in an effect), so blocks that run
  // scripts in their own effects already see the saved store.
  const storeRef = useRef(store || {});
  const lastStore = useRef(store);
  if (store !== lastStore.current) {
    lastStore.current = store;
    storeRef.current = store || {};
  }
  return useMemo(() => {
    if (!app) return null;
    const saveStore = (next) => {
      storeRef.current = next || {};
      onSaveStore(storeRef.current);
    };
    const runAction = (spec, extraArgs) => {
      const name = typeof spec === "string" ? spec : spec?.action;
      const args = { ...(spec && typeof spec === "object" ? spec.args : null), ...extraArgs };
      if (name === "goToPage") {
        if (layout.pages[args.page]) setPageId(args.page);
        return undefined;
      }
      if (name === "closeMiniApp") return onClose();
      if (name === "setStore") {
        if (typeof args.key === "string" && args.key) saveStore({ ...storeRef.current, [args.key]: args.value });
        return undefined;
      }
      if (name === "pickImage") return engine.runAction(spec, { ...extraArgs, onPicked: (key, uri) => saveStore({ ...storeRef.current, [key]: uri }) });
      return engine.runAction(spec, extraArgs);
    };
    return {
      ...engine,
      data: { ...engine.data, store: store || {} },
      runAction,
      miniApp: {
        id: app.id,
        name: app.name,
        color: app.color,
        emoji: app.emoji,
        modules: Array.isArray(app.modules) ? app.modules : [],
        // Changes when packages are installed or removed, so the app restarts with them.
        packagesAt: app.packagesAt || 0,
        getStore: () => storeRef.current,
        saveStore,
        // What the user allowed this app ({ internet: true|false }).
        permissions: app.permissions || {},
        setPermission: (key, value) => onSetPermission?.(key, value),
      },
    };
  }, [engine, app, layout, store, pageId]);
}

/**
 * The way out of a full screen app that has no header, the way a phone does
 * it: a swipe in from the screen's edge goes back (inside the app first, then
 * out of it), and a small handle at the top, like the one on an iOS sheet,
 * closes it. (It used to be an X in the corner, like a web page's.)
 */
function CloseHandle({ top, onBack, onClose }) {
  const backRef = useRef(onBack);
  backRef.current = onBack;
  const swipe = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => g.dx > 12 && Math.abs(g.dy) < 20,
      onPanResponderRelease: (_e, g) => {
        if (g.dx > 70) backRef.current();
      },
    }),
  ).current;
  return (
    <>
      <View {...swipe.panHandlers} style={{ position: "absolute", top: top + 40, bottom: 90, left: 0, width: 18, zIndex: 5 }} />
      <TouchableOpacity
        onPress={onClose}
        hitSlop={{ top: 10, bottom: 14, left: 30, right: 30 }}
        accessibilityRole="button"
        accessibilityLabel={t("חזרה לבית")}
        style={{ position: "absolute", top: top + 2, alignSelf: "center", zIndex: 5, paddingVertical: 4, paddingHorizontal: 10 }}
      >
        <View style={{ width: 38, height: 5, borderRadius: 3, backgroundColor: T.textSecondary, opacity: 0.55 }} />
      </TouchableOpacity>
    </>
  );
}

export default function MiniAppScreen({ app, layout, miniEngine, pageId, setPageId, onClose, onEdit }) {
  const insets = useSafeAreaInsets();
  const tabs = miniAppTabs(layout, app.tabsShown);
  const page = layout.pages[pageId] || layout.pages[tabs[0]?.id] || null;
  const behavior = app.behavior || {};
  const showTabs = behavior.tabBar !== "hidden" && tabs.length > 1;
  const showHeader = behavior.header !== false;

  // Opens and closes like an app does: it grows in, and shrinks away.
  const shown = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(shown, { toValue: 1, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [shown]);
  const closing = useRef(false);
  const close = () => {
    if (closing.current) return;
    closing.current = true;
    Animated.timing(shown, { toValue: 0, duration: 180, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(() => onClose());
  };
  // "Back": one screen back inside the app, and out of it from its first screen.
  const back = async () => {
    if (!(await appBack())) close();
  };
  const backRef = useRef(back);
  backRef.current = back;
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      backRef.current();
      return true;
    });
    return () => sub.remove();
  }, []);

  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        { backgroundColor: T.bg, paddingTop: insets.top, zIndex: 1500, elevation: 15 },
        { opacity: shown, transform: [{ scale: shown.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) }] },
      ]}
    >
      {showHeader ? (
        <View style={flip({ flexDirection: "row-reverse", alignItems: "center", paddingHorizontal: 14, paddingVertical: 10, gap: 10 })}>
          <View
            style={{
              width: 34,
              height: 34,
              borderRadius: 9,
              backgroundColor: app.color || T.accent,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ fontSize: 19 }}>{app.emoji || "📱"}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={flip({ color: T.text, fontSize: 18, fontWeight: "800", textAlign: "right" })} numberOfLines={1}>
              {page?.title && page.title !== app.name && tabs.length > 1 ? page.title : app.name}
            </Text>
          </View>
          {onEdit ? (
            <TouchableOpacity onPress={onEdit} hitSlop={10} accessibilityLabel={t("עריכת האפליקציה")}>
              <Ionicons name="color-wand-outline" size={22} color={T.accent} />
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity onPress={close} hitSlop={10} accessibilityLabel={t("חזרה לבית")}>
            <Ionicons name="chevron-down" size={26} color={T.textSecondary} />
          </TouchableOpacity>
        </View>
      ) : behavior.closeButton === false ? null : (
        <CloseHandle top={insets.top} onBack={back} onClose={close} />
      )}
      <View style={{ flex: 1 }}>
        <EngineContext.Provider value={miniEngine}>
          <TabBarContext.Provider value={showTabs}>
            <PageView page={page} />
          </TabBarContext.Provider>
        </EngineContext.Provider>
      </View>
      <FloatingButton isVisible={!!page?.fab} onPress={() => miniEngine.runAction(page?.fab)} />
      {showTabs ? <BottomTabs viewMode={pageId} setViewMode={setPageId} tabs={tabs} /> : null}
    </Animated.View>
  );
}
