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
import { View, TouchableOpacity, StyleSheet, Platform, Animated, Easing, BackHandler, useWindowDimensions } from "react-native";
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
import { t, isRTL } from "../../shared/i18n";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import { EDGE, backSwipeTarget, swipedBack } from "./react/AppParts.js";
import { AppIdContext } from "./activeApp.js";

export function useMiniAppEngine({ engine, app, layout, store, onSaveStore, onSetPermission, onSetWidget, onUpdateApp, onClose, pageId, setPageId }) {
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
        // Its home screen widget (engine/appWidgets.js): api.widget.*
        widget: {
          get: () => app.widget || null,
          set: (w) => onSetWidget?.(w),
        },
        // Badge, Siri / Shortcuts actions and share kinds (engine/appSystem.js).
        badge: app.badge || 0,
        actions: app.actions || [],
        receives: app.receives || [],
        update: (patch) => onUpdateApp?.(patch),
      },
    };
  }, [engine, app, layout, store, pageId]);
}

/**
 * The way out of a full screen app that has no header, the way a phone does
 * it: a small handle at the top, like the one on an iOS sheet. A tap closes
 * the app, and pulling it down drags the whole app away with the finger.
 * (It used to be an X in the corner, like a web page's.)
 */
function CloseHandle({ top, onClose, onLongPress, gesture }) {
  return (
    <GestureDetector gesture={gesture}>
      <View collapsable={false} style={{ position: "absolute", top, alignSelf: "center", zIndex: 5, paddingHorizontal: 50, paddingBottom: 10 }}>
        <TouchableOpacity
          onPress={onClose}
          onLongPress={onLongPress}
          delayLongPress={350}
          hitSlop={{ top: 10, bottom: 14, left: 30, right: 30 }}
          accessibilityRole="button"
          accessibilityLabel={t("חזרה לבית")}
          style={{ marginTop: 2, paddingVertical: 4, paddingHorizontal: 10 }}
        >
          <View style={{ width: 38, height: 5, borderRadius: 3, backgroundColor: T.textSecondary, opacity: 0.55 }} />
        </TouchableOpacity>
      </View>
    </GestureDetector>
  );
}

/**
 * Several apps can be open at once (src/bayit/OpenApps.js). Only the
 * `active` one is shown; the others stay mounted, hidden, just as they were
 * left. Leaving (the handle, the chevron, a swipe) only hides the app: it
 * keeps running until it is closed in the open apps switcher.
 * onLeave runs as the app starts to leave (a picture for the switcher is
 * taken then, from viewRef); onSwitcher opens the switcher (long press on
 * the handle or the chevron).
 */
export default function MiniAppScreen({ app, layout, miniEngine, pageId, setPageId, onClose, onEdit, active = true, onLeave, onSwitcher, viewRef }) {
  const insets = useSafeAreaInsets();
  const tabs = miniAppTabs(layout, app.tabsShown);
  const page = layout.pages[pageId] || layout.pages[tabs[0]?.id] || null;
  const behavior = app.behavior || {};
  const showTabs = behavior.tabBar !== "hidden" && tabs.length > 1;
  const showHeader = behavior.header !== false;

  // Opens and closes like an app does: it grows in, and shrinks away.
  // Again each time it comes back from the background.
  const shown = useRef(new Animated.Value(0)).current;
  const closing = useRef(false);
  const drag = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  useEffect(() => {
    if (!active) return;
    closing.current = false;
    drag.setValue({ x: 0, y: 0 });
    shown.setValue(0);
    Animated.timing(shown, { toValue: 1, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [active, shown, drag]);
  const close = () => {
    if (closing.current) return;
    closing.current = true;
    onLeave?.();
    Animated.timing(shown, { toValue: 0, duration: 180, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(() => onClose());
  };
  // "Back" (Android's button): one screen back inside the app, and out of it
  // from its first screen.
  const back = async () => {
    if (!(await appBack())) close();
  };
  const backRef = useRef(back);
  backRef.current = back;
  useEffect(() => {
    if (!active) return undefined;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      backRef.current();
      return true;
    });
    return () => sub.remove();
  }, [active]);

  const { width, height } = useWindowDimensions();
  const live = useRef({});
  live.current = { width, height, onClose, onLeave };
  const native = Platform.OS !== "web";
  const leave = (to) => {
    if (closing.current) return;
    closing.current = true;
    live.current.onLeave?.();
    Animated.timing(drag, { toValue: to, duration: 190, easing: Easing.out(Easing.cubic), useNativeDriver: native }).start(() => live.current.onClose());
  };
  const settle = () => Animated.spring(drag, { toValue: { x: 0, y: 0 }, bounciness: 0, speed: 20, useNativeDriver: native }).start();
  // Native gestures (react-native-gesture-handler), so they work on the phone
  // and don't fight scrolling. From the screen's leading edge: one screen
  // back inside the app when there is one, otherwise the whole app follows
  // the finger and leaves.
  const rtl = isRTL();
  const sign = rtl ? -1 : 1;
  const swipe = useRef({ target: null, moved: false });
  const edgePan = usePanGesture({
    disableReanimated: true,
    activeOffsetX: rtl ? -10 : 10,
    failOffsetY: [-20, 20],
    hitSlop: rtl ? { right: 0, width: EDGE } : { left: 0, width: EDGE },
    onBegin: () => {
      swipe.current = { target: backSwipeTarget(), moved: false };
    },
    onUpdate: (e) => {
      const w = live.current.width;
      const dx = Math.max(0, sign * e.translationX);
      swipe.current.moved = true;
      if (swipe.current.target) swipe.current.target.move(dx / w);
      else drag.setValue({ x: sign * dx, y: 0 });
    },
    onDeactivate: (e) => {
      const { target, moved } = swipe.current;
      if (!moved) return;
      swipe.current.moved = false;
      const w = live.current.width;
      const done = !e.canceled && swipedBack(sign * e.translationX, (sign * e.velocityX) / 1000, w);
      if (target) target.end(done);
      else if (done) leave({ x: sign * w, y: 0 });
      else settle();
    },
  });
  // Pulling the handle down drags the app away, like a sheet.
  const pulled = useRef(false);
  const handlePan = usePanGesture({
    disableReanimated: true,
    activeOffsetY: 6,
    failOffsetX: [-20, 20],
    onUpdate: (e) => {
      pulled.current = true;
      drag.setValue({ x: 0, y: Math.max(0, e.translationY) });
    },
    onDeactivate: (e) => {
      if (!pulled.current) return;
      pulled.current = false;
      if (!e.canceled && (e.translationY > 120 || (e.translationY > 30 && e.velocityY > 600))) leave({ x: 0, y: live.current.height });
      else settle();
    },
  });

  return (
    <Animated.View
      ref={viewRef}
      collapsable={false}
      pointerEvents={active ? "auto" : "none"}
      style={[
        StyleSheet.absoluteFill,
        { backgroundColor: T.bg, paddingTop: insets.top, zIndex: 1500, elevation: 15 },
        active ? null : { display: "none" },
        { opacity: shown, transform: [{ translateX: drag.x }, { translateY: drag.y }, { scale: shown.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) }] },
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
          <TouchableOpacity onPress={close} onLongPress={onSwitcher} delayLongPress={350} hitSlop={10} accessibilityLabel={t("חזרה לבית")}>
            <Ionicons name="chevron-down" size={26} color={T.textSecondary} />
          </TouchableOpacity>
        </View>
      ) : behavior.closeButton === false ? null : (
        <CloseHandle top={insets.top} onClose={close} onLongPress={onSwitcher} gesture={handlePan} />
      )}
      <GestureDetector gesture={edgePan}>
        <View style={{ flex: 1 }} collapsable={false}>
          <AppIdContext.Provider value={app.id}>
            <EngineContext.Provider value={miniEngine}>
              <TabBarContext.Provider value={showTabs}>
                <PageView page={page} />
              </TabBarContext.Provider>
            </EngineContext.Provider>
          </AppIdContext.Provider>
        </View>
      </GestureDetector>
      <FloatingButton isVisible={!!page?.fab} onPress={() => miniEngine.runAction(page?.fab)} />
      {showTabs ? <BottomTabs viewMode={pageId} setViewMode={setPageId} tabs={tabs} /> : null}
    </Animated.View>
  );
}
