/**
 * Several apps open at once inside בית, and the switcher that shows them.
 *
 * Leaving an app (its handle, its chevron, a swipe, the salary app's home
 * button) only hides it: it stays mounted, with its screen, its stack of
 * pages, typed text and its running sandbox, until the user closes it in
 * the switcher. A picture of its screen is taken as it leaves, for its card.
 *
 * The salary app is one of them: it is always mounted under בית's home
 * screen; "closing" it in the switcher puts it back on its first screen.
 * .ipa apps are not: iOS runs one of those at a time, in place of בית.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { View, ScrollView, TouchableOpacity, StyleSheet, Image, Animated, Easing, Platform, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import * as Haptics from "expo-haptics";
import Text from "../shared/i18n/Text";
import Ionicons from "../shared/i18n/Ionicons";
import { darkTheme as T, flip } from "../shared/theme.js";
import { t } from "../shared/i18n";
import MiniAppScreen, { useMiniAppEngine } from "./engine/MiniAppScreen.js";
import { miniAppLayout } from "./engine/miniApps.js";
import { isKnownBlockType } from "./engine/registry.js";

import { MAX_OPEN_APPS, withOpened } from "./engine/activeApp.js";

export { MAX_OPEN_APPS, withOpened };

let shot;
/**
 * A picture of a view, for its card in the switcher: a small JPEG file, or
 * null where pictures can't be taken (web, or a build from before
 * react-native-view-shot was added).
 */
export async function snapView(ref) {
  if (Platform.OS === "web" || !ref?.current) return null;
  try {
    if (shot === undefined) {
      shot = null;
      shot = require("react-native-view-shot");
    }
    if (!shot?.captureRef) return null;
    const work = shot.captureRef(ref, { format: "jpg", quality: 0.6, result: "tmpfile", width: 360 });
    // Never hold the user up for it.
    const late = new Promise((resolve) => setTimeout(() => resolve(null), 400));
    return (await Promise.race([work, late])) || null;
  } catch (e) {
    return null;
  }
}

/**
 * One app the user built, open (on screen when `active`, hidden otherwise).
 * Its page and its engine are its own, so it is found as it was left.
 */
export function RunningApp({ app, engine, store, active, onSaveStore, onChangeApp, onHome, onQuit, onEdit, onSwitcher, onSnap }) {
  const layout = useMemo(() => miniAppLayout(app, isKnownBlockType).layout, [app]);
  const [pageId, setPageId] = useState(() => {
    const start = app.behavior?.startPage;
    return start && layout.pages[start] ? start : layout.tabs[0];
  });
  const viewRef = useRef(null);
  const quit = useRef(onQuit);
  quit.current = onQuit;
  const miniEngine = useMiniAppEngine({
    engine,
    app,
    layout,
    store,
    onSaveStore,
    onSetPermission: (key, value) => onChangeApp((a) => ({ ...a, permissions: { ...(a.permissions || {}), [key]: value } })),
    // api.widget.set / clear: the app's home screen widget is part of the app.
    onSetWidget: (widget) =>
      JSON.stringify(app.widget || null) !== JSON.stringify(widget || null) &&
      onChangeApp((a) => {
        const next = { ...a };
        if (widget) next.widget = widget;
        else delete next.widget;
        return next;
      }),
    // api.badge / api.actions / api.share.accept: saved with the app (appSystem.js).
    onUpdateApp: (patch) => {
      const apply = (a) => {
        const next = { ...a };
        for (const k of ["badge", "actions", "receives"]) {
          if (!(k in patch)) continue;
          const v = patch[k];
          if (!v || (Array.isArray(v) && !v.length)) delete next[k];
          else next[k] = v;
        }
        return next;
      };
      // Apps set these every time they start: save only a real change.
      if (JSON.stringify(apply(app)) === JSON.stringify(app)) return;
      onChangeApp(apply);
    },
    // The closeMiniApp action (the app asked to end itself): it is closed.
    // (The handle and the chevron only go back to בית; see MiniAppScreen.)
    onClose: () => quit.current?.(),
    pageId,
    setPageId,
  });
  if (!miniEngine) return null;
  return (
    <MiniAppScreen
      app={app}
      layout={layout}
      miniEngine={miniEngine}
      pageId={layout.pages[pageId] ? pageId : layout.tabs[0]}
      setPageId={setPageId}
      onClose={onHome}
      onEdit={onEdit}
      active={active}
      viewRef={viewRef}
      onLeave={() => snapView(viewRef).then((uri) => uri && onSnap?.(uri))}
      onSwitcher={() => {
        snapView(viewRef).then((uri) => {
          if (uri) onSnap?.(uri);
          onSwitcher?.();
        });
      }}
    />
  );
}

const tap = (style) => {
  try {
    if (style) Haptics.impactAsync(style);
    else Haptics.selectionAsync();
  } catch (e) {
    // no haptics (web)
  }
};

function AppIcon({ item, size }) {
  const r = size * 0.24;
  if (item.iconUri) {
    return (
      <View style={{ width: size, height: size, borderRadius: r, overflow: "hidden", backgroundColor: "#0B1E3F" }}>
        <Image source={{ uri: item.iconUri }} style={{ width: size, height: size }} />
      </View>
    );
  }
  return (
    <View style={{ width: size, height: size, borderRadius: r, backgroundColor: item.color || T.accent, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ fontSize: size * 0.55 }}>{item.emoji || "📱"}</Text>
    </View>
  );
}

/** One open app's card: tap opens it, a swipe up (or its ✕) closes it. */
function Card({ item, width, height, onOpen, onClose }) {
  const lift = useRef(new Animated.Value(0)).current;
  const gone = useRef(false);
  const live = useRef({});
  live.current = { onClose, height };
  const native = Platform.OS !== "web";
  const close = () => {
    if (gone.current) return;
    gone.current = true;
    tap(Haptics.ImpactFeedbackStyle.Light);
    Animated.timing(lift, { toValue: -live.current.height * 1.4, duration: 200, easing: Easing.in(Easing.cubic), useNativeDriver: native }).start(() =>
      live.current.onClose(),
    );
  };
  const pan = usePanGesture({
    disableReanimated: true,
    activeOffsetY: [-12, 12],
    failOffsetX: [-14, 14],
    onUpdate: (e) => {
      // Up follows the finger; down only a little, like a rubber band.
      const y = e.translationY;
      lift.setValue(y < 0 ? y : y * 0.15);
    },
    onDeactivate: (e) => {
      if (gone.current) return;
      const y = e.translationY;
      if (!e.canceled && (y < -live.current.height * 0.3 || (y < -40 && e.velocityY < -700))) close();
      else Animated.spring(lift, { toValue: 0, bounciness: 4, speed: 16, useNativeDriver: native }).start();
    },
  });
  const fade = lift.interpolate({ inputRange: [-height, 0], outputRange: [0.2, 1], extrapolate: "clamp" });
  return (
    <GestureDetector gesture={pan}>
      <Animated.View collapsable={false} style={{ width, marginHorizontal: 9, opacity: fade, transform: [{ translateY: lift }] }} testID={`switcher-card-${item.id}`}>
        <View style={flip({ flexDirection: "row-reverse", alignItems: "center", gap: 8, marginBottom: 10, paddingHorizontal: 4 })}>
          <AppIcon item={item} size={30} />
          <Text style={flip({ flex: 1, color: "#fff", fontSize: 15, fontWeight: "700", textAlign: "right" })} numberOfLines={1}>
            {item.name}
          </Text>
          <TouchableOpacity onPress={close} hitSlop={10} accessibilityRole="button" accessibilityLabel={t("סגירת {0}", item.name)} testID={`switcher-close-${item.id}`}>
            <Ionicons name="close-circle" size={26} color="rgba(255,255,255,0.75)" />
          </TouchableOpacity>
        </View>
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => {
            tap();
            onOpen();
          }}
          accessibilityRole="button"
          accessibilityLabel={t("פתיחת {0}", item.name)}
          style={[styles.preview, { width, height, backgroundColor: item.bg || T.bg }]}
        >
          {item.snap ? (
            <Image source={{ uri: item.snap }} style={{ width, height }} resizeMode="cover" />
          ) : (
            // No picture yet (or none can be taken here): the app's icon.
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 12 }}>
              <AppIcon item={item} size={78} />
              {item.note ? <Text style={{ color: T.textSecondary, fontSize: 13 }}>{item.note}</Text> : null}
            </View>
          )}
        </TouchableOpacity>
      </Animated.View>
    </GestureDetector>
  );
}

/**
 * The open apps, as cards side by side (newest first), like the phone's own
 * app switcher. A tap on a card opens that app; a swipe up or its ✕ closes
 * it; a tap on the empty space goes back to where the user was, and "בית"
 * to the home screen.
 * items: [{ id, name, emoji, color, iconUri, snap, note }]
 */
export function AppSwitcher({ visible, items, onOpen, onCloseApp, onCloseAll, onDismiss, onHome }) {
  const insets = useSafeAreaInsets();
  const { width: W, height: H } = useWindowDimensions();
  const shown = useRef(new Animated.Value(0)).current;
  const [mounted, setMounted] = useState(visible);
  useEffect(() => {
    if (visible) setMounted(true);
    Animated.timing(shown, { toValue: visible ? 1 : 0, duration: visible ? 220 : 160, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(
      ({ finished }) => finished && !visible && setMounted(false),
    );
  }, [visible, shown]);
  if (!mounted) return null;
  const cardW = Math.min(Math.round(W * 0.62), 320);
  const cardH = Math.round(cardW * (H / W));
  const maxH = H - insets.top - insets.bottom - 190;
  const scale = cardH > maxH ? maxH / cardH : 1;
  const w = Math.round(cardW * scale);
  const h = Math.round(cardH * scale);
  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom, opacity: shown }]}
      pointerEvents={visible ? "auto" : "none"}
      testID="app-switcher"
    >
      <TouchableOpacity activeOpacity={1} style={StyleSheet.absoluteFill} onPress={onDismiss} accessibilityLabel={t("חזרה לבית")} />
      <View style={flip({ flexDirection: "row-reverse", alignItems: "center", paddingHorizontal: 22, paddingTop: 14 })} pointerEvents="box-none">
        <Text style={flip({ flex: 1, color: "#fff", fontSize: 26, fontWeight: "900", textAlign: "right" })}>{t("אפליקציות פתוחות")}</Text>
        {items.length > 1 ? (
          <TouchableOpacity onPress={onCloseAll} style={styles.pill} accessibilityRole="button" testID="switcher-close-all">
            <Text style={styles.pillText}>{t("סגירת הכל")}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      <View style={{ flex: 1, justifyContent: "center" }} pointerEvents="box-none">
        {items.length ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            snapToInterval={w + 18}
            decelerationRate="fast"
            contentContainerStyle={{ paddingHorizontal: (W - w) / 2 - 9, alignItems: "center", flexGrow: items.length === 1 ? 1 : 0, justifyContent: "center" }}
          >
            {items.map((item) => (
              <Card key={item.id} item={item} width={w} height={h} onOpen={() => onOpen(item.id)} onClose={() => onCloseApp(item.id)} />
            ))}
          </ScrollView>
        ) : (
          <View style={{ alignItems: "center", gap: 10 }} pointerEvents="none">
            <Ionicons name="albums-outline" size={44} color="rgba(255,255,255,0.5)" />
            <Text style={{ color: "rgba(255,255,255,0.75)", fontSize: 16 }}>{t("אין אפליקציות פתוחות")}</Text>
          </View>
        )}
      </View>
      <Text style={styles.hint} pointerEvents="none">
        {items.length ? t("מחליקים כרטיס למעלה כדי לסגור אותו") : " "}
      </Text>
      <TouchableOpacity onPress={onHome} style={styles.homeBtn} accessibilityRole="button" testID="switcher-home">
        <Ionicons name="home" size={18} color="#fff" />
        <Text style={styles.pillText}>{t("בית")}</Text>
      </TouchableOpacity>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // Above an open app (1500) and בית's home screen (1400).
  root: { backgroundColor: "#0A0C14", zIndex: 1700, elevation: 17 },
  preview: { borderRadius: 22, overflow: "hidden", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.25)" },
  pill: { backgroundColor: "rgba(255,255,255,0.14)", paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18 },
  pillText: { color: "#fff", fontSize: 14, fontWeight: "700" },
  hint: { color: "rgba(255,255,255,0.55)", fontSize: 13, textAlign: "center", marginBottom: 12 },
  homeBtn: {
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(255,255,255,0.14)",
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 22,
    marginBottom: 16,
  },
});
