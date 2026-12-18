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
import { useSafeAreaInsets } from "react-native-safe-area-context";

/**
 * A bottom sheet that follows the finger and closes in one smooth motion.
 *
 * Used instead of the native iOS "pageSheet" modal (which bounced back up
 * before closing on a swipe) and of @gorhom/bottom-sheet (which stopped
 * presenting after the Expo 58 / Reanimated 4 / RN 0.88 upgrade). The drag
 * and the close run in JS with core Animated on the native driver.
 *
 * `children` is a function that receives ({ dragHandlers, scrollProps }):
 *  - dragHandlers: spread on the handle/header; they always drag the sheet.
 *  - scrollProps: spread on the content ScrollView. While it is scrolled to
 *    the top, pulling down anywhere on the content drags the sheet too (as
 *    the native sheet did); otherwise the content scrolls.
 */
/** Combines SwipeSheet's scrollProps with another set (e.g. useSheetKeyboard). */
export const mergeScrollProps = (a = {}, b = {}) => ({
  ...a,
  ...b,
  onScroll: (e) => {
    a.onScroll?.(e);
    b.onScroll?.(e);
  },
});

export default function SwipeSheet({ visible, onClose, children, backgroundColor = "#fff" }) {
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
      onMoveShouldSetPanResponderCapture: (_, g) =>
        atTop.current && g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx) * 1.2,
      onPanResponderMove: (_, g) => translateY.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (...a) => release(...a),
      onPanResponderTerminate: () =>
        Animated.spring(translateY, { toValue: 0, useNativeDriver: true }).start(),
    }),
  ).current;

  const scrollProps = {
    onScroll: (e) => {
      atTop.current = e.nativeEvent.contentOffset.y <= 0;
    },
    scrollEventThrottle: 16,
    // No rubber-band at the top: pulling down there moves the sheet.
    bounces: false,
  };

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dy > 4 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (_, g) => translateY.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (...a) => release(...a),
      onPanResponderTerminate: () =>
        Animated.spring(translateY, { toValue: 0, useNativeDriver: true }).start(),
    }),
  ).current;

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
        <View style={styles.content} {...contentPan.panHandlers}>
          {children({ dragHandlers: pan.panHandlers, scrollProps })}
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
