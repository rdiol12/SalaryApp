import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  Modal,
  View,
  Animated,
  Pressable,
  StyleSheet,
  Easing,
  useWindowDimensions,
} from "react-native";
import {
  GestureHandlerRootView,
  GestureDetector,
  usePanGesture,
  ScrollView as GHScrollView,
} from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { darkTheme as T } from "../../constants/theme.js";
import { smokeLog } from "../../debug/drawerSmoke.js";

const SheetContext = createContext(null);

/**
 * The sheet's scroll view. Use it (from the render args) for the content, so
 * a pull down while it is scrolled to the top drags the sheet, and scrolling
 * keeps working otherwise.
 */
function SheetScrollView({ onScroll, ...props }) {
  const sheet = useContext(SheetContext);
  const { hasScroll, scrollY } = sheet;
  useEffect(() => {
    hasScroll.current = true;
    scrollY.current = 0;
    return () => {
      hasScroll.current = false;
    };
  }, [hasScroll, scrollY]);
  return (
    <GHScrollView
      {...props}
      simultaneousWith={sheet.pan}
      bounces={false}
      overScrollMode="never"
      scrollEventThrottle={16}
      onScroll={(e) => {
        scrollY.current = e.nativeEvent.contentOffset.y;
        onScroll?.(e);
      }}
    />
  );
}

/**
 * A bottom sheet that follows the finger and closes in one smooth motion.
 *
 * The native iOS "pageSheet" modal refuses a swipe dismiss, so this sheet
 * does the drag and the close itself. The drag is a react-native-gesture-
 * handler pan on the native side: PanResponder (JS responder) moves never
 * reached the sheet inside the Modal on device, although they did on web.
 *
 * `children` is a function that receives ({ dragHandlers, SheetScrollView }):
 *  - dragHandlers: spread on the handle/header View; a drag that starts there
 *    always moves the sheet.
 *  - SheetScrollView: use it for the scrolling content. While it is scrolled
 *    to the top, pulling down anywhere on it drags the sheet too.
 */
export default function SwipeSheet({ visible, onClose, children, backgroundColor = T.cardBg }) {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const translateY = useRef(new Animated.Value(height)).current;
  const [mounted, setMounted] = useState(visible);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const contentRef = useRef(null);
  const headerRef = useRef(null);
  const headerBottom = useRef(0);
  const hasScroll = useRef(false);
  const scrollY = useRef(0);
  const dragging = useRef(false);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      scrollY.current = 0;
      translateY.setValue(height);
      Animated.spring(translateY, {
        toValue: 0,
        useNativeDriver: true,
        damping: 26,
        stiffness: 220,
        mass: 1,
      }).start();
    } else if (mounted) {
      Animated.timing(translateY, {
        toValue: height,
        duration: 220,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start(({ finished }) => finished && setMounted(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const springBack = () =>
    Animated.spring(translateY, {
      toValue: 0,
      useNativeDriver: true,
      damping: 26,
      stiffness: 260,
    }).start();

  const pan = usePanGesture({
    disableReanimated: true,
    // Only a downward drag starts it; sideways drags are left alone.
    activeOffsetY: 10,
    failOffsetX: [-20, 20],
    onBegin: (e) => {
      // A drag from the header always moves the sheet; from the content
      // only while it is scrolled to the top (otherwise it scrolls).
      const inHeader = e.y <= headerBottom.current;
      dragging.current =
        inHeader || (hasScroll.current && scrollY.current <= 0);
      smokeLog("pan begin y", Math.round(e.y), "hb", Math.round(headerBottom.current), "scroll", Math.round(scrollY.current), "drag", dragging.current);
    },
    onUpdate: (e) => {
      if (dragging.current) translateY.setValue(Math.max(0, e.translationY));
    },
    onDeactivate: (e) => {
      smokeLog("pan end dy", Math.round(e.translationY), "vy", Math.round(e.velocityY), "canceled", e.canceled, "drag", dragging.current);
      if (!dragging.current) return;
      dragging.current = false;
      if (!e.canceled && (e.translationY > 120 || e.velocityY > 800)) {
        onCloseRef.current?.();
      } else {
        springBack();
      }
    },
  });

  const measureHeader = () => {
    if (!headerRef.current || !contentRef.current) return;
    headerRef.current.measureLayout(
      contentRef.current,
      (_x, y, _w, h) => {
        headerBottom.current = y + h;
      },
      () => {},
    );
  };

  const sheetValue = useMemo(() => ({ pan, hasScroll, scrollY }), [pan]);

  const dragHandlers = {
    ref: headerRef,
    // A real native view, so it is measured and never flattened away.
    collapsable: false,
    onLayout: measureHeader,
  };

  if (!mounted) return null;

  const backdropOpacity = translateY.interpolate({
    inputRange: [0, height],
    outputRange: [1, 0],
    extrapolate: "clamp",
  });

  return (
    <Modal
      visible
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      {/* Gestures inside a Modal need their own root view. */}
      <GestureHandlerRootView style={styles.root}>
        <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]}>
          <Pressable style={styles.fill} onPress={onClose} />
        </Animated.View>
        <Animated.View
          style={[
            styles.sheet,
            { marginTop: insets.top + 10, backgroundColor, transform: [{ translateY }] },
          ]}
        >
          <SheetContext.Provider value={sheetValue}>
            <GestureDetector gesture={pan}>
              <View ref={contentRef} style={styles.content} collapsable={false}>
                {children({ dragHandlers, SheetScrollView })}
              </View>
            </GestureDetector>
          </SheetContext.Provider>
        </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  // Explicit size: absoluteFillObject was laid out 0 high on device.
  backdrop: {
    position: "absolute",
    top: 0,
    left: 0,
    width: "100%",
    height: "100%",
    backgroundColor: "rgba(0,0,0,0.4)",
  },
  fill: { width: "100%", height: "100%" },
  sheet: {
    flex: 1,
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
    overflow: "hidden",
  },
  content: { flex: 1 },
});
