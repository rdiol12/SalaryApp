import React, { useEffect, useRef, useState } from "react";
import {
  Modal,
  View,
  Animated,
  PanResponder,
  Pressable,
  StyleSheet,
  Easing,
  useWindowDimensions,
} from "react-native";
import { smokeLog } from "../../debug/drawerSmoke.js";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { darkTheme as T } from "../../constants/theme.js";

/**
 * A bottom sheet that follows the finger and closes in one smooth motion.
 *
 * The native iOS "pageSheet" modal in React Native 0.74 refuses a swipe
 * dismiss (modalInPresentation): the sheet bounced back up, then JS closed
 * it with a second animation, which looked like a jump. This sheet does the
 * drag and the close in JS instead.
 *
 * `children` is a function that receives ({ dragHandlers, scrollProps }):
 *  - dragHandlers: spread on the handle/header; they always drag the sheet.
 *  - scrollProps: spread on the content ScrollView. While it is scrolled to
 *    the top, pulling down anywhere on the content drags the sheet too (as
 *    the native sheet did); otherwise the content scrolls.
 */
export default function SwipeSheet({ visible, onClose, children, backgroundColor = T.cardBg }) {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const translateY = useRef(new Animated.Value(height)).current;
  const [mounted, setMounted] = useState(visible);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const atTop = useRef(true);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      atTop.current = true;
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

  const release = (_, g) => {
    smokeLog("release dy", Math.round(g.dy), "vy", g.vy.toFixed(2));
    if (g.dy > 120 || g.vy > 0.8) {
      onCloseRef.current?.();
    } else {
      Animated.spring(translateY, {
        toValue: 0,
        useNativeDriver: true,
        damping: 26,
        stiffness: 260,
      }).start();
    }
  };

  // Content: claims the drag only when the content is at the top and the
  // finger moves down, so normal scrolling keeps working.
  const contentPan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => {
        const r = atTop.current && g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx) * 1.2;
        smokeLog("content capture?", r, "atTop", atTop.current, "dy", Math.round(g.dy));
        return r;
      },
      onPanResponderGrant: () => smokeLog("content GRANT"),
      onPanResponderMove: (_, g) => translateY.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (...a) => release(...a),
      onPanResponderTerminate: () => {
        smokeLog("TERMINATE");
        Animated.spring(translateY, { toValue: 0, useNativeDriver: true }).start();
      },
    }),
  ).current;

  const scrollProps = {
    onScroll: (e) => {
      smokeLog("scroll y", Math.round(e.nativeEvent.contentOffset.y));
      atTop.current = e.nativeEvent.contentOffset.y <= 0;
    },
    scrollEventThrottle: 16,
    // No rubber-band at the top: pulling down there moves the sheet.
    bounces: false,
  };

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => {
        const r = g.dy > 4 && Math.abs(g.dy) > Math.abs(g.dx);
        smokeLog("header move?", r, "dy", Math.round(g.dy));
        return r;
      },
      onPanResponderGrant: () => smokeLog("header GRANT"),
      onPanResponderMove: (_, g) => translateY.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (...a) => release(...a),
      onPanResponderTerminate: () => {
        smokeLog("TERMINATE");
        Animated.spring(translateY, { toValue: 0, useNativeDriver: true }).start();
      },
    }),
  ).current;

  // Spread on the drag area; kept as a real native view (see below).
  const dragHandlers = { ...pan.panHandlers, collapsable: false, onLayout: (e) => smokeLog("header layout", e.nativeEvent.layout) };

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
      <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
      </Animated.View>
      <Animated.View
        style={[
          styles.sheet,
          { marginTop: insets.top + 10, backgroundColor, transform: [{ translateY }] },
        ]}
      >
        {/* collapsable={false}: a View with no background is flattened away on
            native (Fabric), so touches on its empty space land on the parent and
            its pan handlers never see them. Web keeps every View, which is why
            this only failed on phones. */}
        <View style={styles.content} collapsable={false} {...contentPan.panHandlers}
          onLayout={(e) => smokeLog("content layout", e.nativeEvent.layout)}
          onTouchStart={(e) => smokeLog("content touchStart y", Math.round(e.nativeEvent.pageY))}>
          {children({ dragHandlers, scrollProps })}
        </View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.4)" },
  sheet: {
    flex: 1,
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
    overflow: "hidden",
  },
  content: { flex: 1 },
});
