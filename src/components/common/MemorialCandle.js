import React, { useEffect, useRef } from "react";
import { View, Animated, Easing, StyleSheet } from "react-native";
import Svg, { Path, Defs, LinearGradient, RadialGradient, Stop, Rect, Ellipse } from "react-native-svg";
import { t } from "../../i18n";

/**
 * A memorial candle (נר נשמה): a glass jar with a softly flickering flame.
 * Core Animated with the native driver, so it costs nothing on the JS thread.
 */
export default function MemorialCandle({ size = 64 }) {
  const flicker = useRef(new Animated.Value(0)).current;
  const sway = useRef(new Animated.Value(0)).current;
  const glow = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = (v, steps) =>
      Animated.loop(
        Animated.sequence(
          steps.map(([to, ms]) =>
            Animated.timing(v, {
              toValue: to,
              duration: ms,
              easing: Easing.inOut(Easing.sin),
              useNativeDriver: true,
            }),
          ),
        ),
      );
    const anims = [
      loop(flicker, [[1, 180], [0.3, 140], [0.8, 220], [0, 260], [0.6, 160], [0.1, 200]]),
      loop(sway, [[1, 600], [-1, 750], [0.4, 450], [-0.6, 550], [0, 400]]),
      loop(glow, [[1, 900], [0.4, 700], [0.8, 600], [0, 900]]),
    ];
    anims.forEach((a) => a.start());
    return () => anims.forEach((a) => a.stop());
  }, [flicker, sway, glow]);

  const w = size;
  const h = size * 1.25;
  const flameH = size * 0.42;
  const flameW = size * 0.22;

  const flameStyle = {
    transform: [
      { translateY: flameH / 2 },
      {
        rotate: sway.interpolate({
          inputRange: [-1, 1],
          outputRange: ["-9deg", "9deg"],
        }),
      },
      {
        scaleY: flicker.interpolate({
          inputRange: [0, 1],
          outputRange: [0.8, 1.15],
        }),
      },
      {
        scaleX: flicker.interpolate({
          inputRange: [0, 1],
          outputRange: [1.08, 0.88],
        }),
      },
      { translateY: -flameH / 2 },
    ],
  };

  const glowStyle = {
    opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.25, 0.9] }),
    transform: [
      { scale: glow.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1.2] }) },
    ],
  };

  const jarTop = h * 0.42;
  const jarH = h - jarTop;

  return (
    <View style={{ width: w, height: h }} accessibilityLabel={t("נר נשמה")}>
      {/* Halo */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.abs,
          {
            left: w / 2 - size * 0.5,
            top: jarTop - size * 0.62,
            width: size,
            height: size,
          },
          glowStyle,
        ]}
      >
        <Svg width={size} height={size}>
          <Defs>
            <RadialGradient id="halo" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor="#FFC24B" stopOpacity="0.55" />
              <Stop offset="1" stopColor="#FFC24B" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect width={size} height={size} fill="url(#halo)" />
        </Svg>
      </Animated.View>

      {/* Jar */}
      <View style={[styles.abs, { left: 0, top: jarTop }]}>
        <Svg width={w} height={jarH}>
          <Defs>
            <LinearGradient id="glass" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor="#B9C3CF" />
              <Stop offset="0.25" stopColor="#E9EEF3" />
              <Stop offset="0.6" stopColor="#CDD5DE" />
              <Stop offset="1" stopColor="#A3AEBB" />
            </LinearGradient>
            <LinearGradient id="wax" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#FFF6E0" />
              <Stop offset="1" stopColor="#F2E2BC" />
            </LinearGradient>
          </Defs>
          {/* glass body */}
          <Path
            d={`M ${w * 0.18} 2 L ${w * 0.82} 2 L ${w * 0.78} ${jarH - 2} L ${w * 0.22} ${jarH - 2} Z`}
            fill="url(#glass)"
          />
          {/* wax surface */}
          <Ellipse cx={w / 2} cy={jarH * 0.16} rx={w * 0.3} ry={jarH * 0.07} fill="url(#wax)" />
          {/* rim */}
          <Rect x={w * 0.16} y={0} width={w * 0.68} height={3} rx={1.5} fill="#8E99A6" />
          {/* shine */}
          <Rect
            x={w * 0.27}
            y={jarH * 0.3}
            width={w * 0.05}
            height={jarH * 0.5}
            rx={w * 0.025}
            fill="#FFFFFF"
            opacity={0.6}
          />
        </Svg>
      </View>

      {/* Wick */}
      <View
        style={[
          styles.abs,
          {
            left: w / 2 - 1,
            top: jarTop + jarH * 0.16 - size * 0.08,
            width: 2,
            height: size * 0.08,
            backgroundColor: "#3A3A3A",
            borderRadius: 1,
          },
        ]}
      />

      {/* Flame, anchored at its base */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.abs,
          {
            left: w / 2 - flameW / 2,
            top: jarTop + jarH * 0.16 - size * 0.06 - flameH,
            width: flameW,
            height: flameH,
          },
          flameStyle,
        ]}
      >
        <Svg width={flameW} height={flameH} viewBox="0 0 20 40">
          <Defs>
            <LinearGradient id="flameOuter" x1="0" y1="1" x2="0" y2="0">
              <Stop offset="0" stopColor="#FF8A1F" />
              <Stop offset="0.6" stopColor="#FFB534" />
              <Stop offset="1" stopColor="#FFE07A" />
            </LinearGradient>
            <LinearGradient id="flameInner" x1="0" y1="1" x2="0" y2="0">
              <Stop offset="0" stopColor="#7FB8FF" stopOpacity="0.9" />
              <Stop offset="0.35" stopColor="#FFF8D8" />
              <Stop offset="1" stopColor="#FFFFFF" />
            </LinearGradient>
          </Defs>
          <Path
            d="M10 0 C 13 9, 20 17, 20 27 C 20 34.5, 15.5 40, 10 40 C 4.5 40, 0 34.5, 0 27 C 0 17, 7 9, 10 0 Z"
            fill="url(#flameOuter)"
          />
          <Path
            d="M10 14 C 12 20, 15 24, 15 30 C 15 34, 12.8 37, 10 37 C 7.2 37, 5 34, 5 30 C 5 24, 8 20, 10 14 Z"
            fill="url(#flameInner)"
          />
        </Svg>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  abs: { position: "absolute" },
});
