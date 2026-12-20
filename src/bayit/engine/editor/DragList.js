/**
 * A list whose items can be dragged up and down by a handle, for the layout
 * editor. Items keep their own heights (a block's settings can be open);
 * while one is dragged the others slide out of its way, and on release
 * onMove(from, to) is called once.
 *
 *   <DragList items={ids} keyOf={(id) => id} onMove={(from, to) => ...}
 *     renderItem={(item, index, handle) => <Row handle={handle} />} />
 *
 * The handle is a small grip icon to put in the item's row. Dragging only
 * starts from it, so taps, switches and scrolling work as before.
 */
import React, { createContext, useContext, useRef, useState } from "react";
import { Animated, View, StyleSheet } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Ionicons from "../../../shared/i18n/Ionicons";
import { darkTheme as T } from "../../../shared/theme.js";
import { t } from "../../../shared/i18n";
import { dropIndex, shiftFor } from "./dragMath.js";

/** The editor's ScrollView stops scrolling while something is dragged. */
export const DragScrollContext = createContext({ setDragging: () => {} });

function Handle({ index, list }) {
  const { setDragging } = useContext(DragScrollContext);
  // The gesture may keep its first callbacks, so they read current values.
  const now = useRef({});
  now.current = { index, list, setDragging };
  const pan = usePanGesture({
    disableReanimated: true,
    activeOffsetY: [-4, 4],
    onActivate: () => {
      now.current.setDragging(true);
      now.current.list.start(now.current.index);
    },
    onUpdate: (e) => now.current.list.update(e.translationY),
    onDeactivate: (e) => {
      now.current.setDragging(false);
      now.current.list.end(e.canceled);
    },
  });
  return (
    <GestureDetector gesture={pan}>
      <View
        style={styles.handle}
        collapsable={false}
        accessibilityLabel={t("גרירה לשינוי הסדר")}
      >
        <Ionicons name="reorder-three" size={22} color={T.textSecondary} />
      </View>
    </GestureDetector>
  );
}

export default function DragList({ items, keyOf, onMove, renderItem }) {
  const heights = useRef([]);
  const dy = useRef(new Animated.Value(0)).current;
  const [drag, setDrag] = useState(null); // { from, to }
  const live = useRef(null);
  const props = useRef({});
  props.current = { items, onMove };

  const list = useRef({
    start: (from) => {
      dy.setValue(0);
      live.current = { from, to: from };
      setDrag(live.current);
    },
    update: (y) => {
      if (!live.current) return;
      dy.setValue(y);
      const n = props.current.items.length;
      const to = dropIndex(heights.current.slice(0, n), live.current.from, y);
      if (to !== live.current.to) {
        live.current = { ...live.current, to };
        setDrag(live.current);
      }
    },
    end: (canceled) => {
      const done = live.current;
      live.current = null;
      setDrag(null);
      dy.setValue(0);
      if (done && !canceled && done.to !== done.from) props.current.onMove(done.from, done.to);
    },
  }).current;

  return items.map((item, i) => {
    const dragged = drag && drag.from === i;
    const shift = drag && !dragged ? shiftFor(i, drag.from, drag.to, heights.current[drag.from] || 0) : 0;
    return (
      <Animated.View
        key={keyOf(item, i)}
        onLayout={(e) => {
          heights.current[i] = e.nativeEvent.layout.height;
        }}
        style={[
          dragged
            ? [styles.dragged, { transform: [{ translateY: dy }] }]
            : shift
              ? { transform: [{ translateY: shift }] }
              : null,
        ]}
      >
        {renderItem(item, i, <Handle index={i} list={list} />)}
      </Animated.View>
    );
  });
}

const styles = StyleSheet.create({
  handle: { paddingHorizontal: 4, paddingVertical: 6, justifyContent: "center" },
  dragged: {
    zIndex: 10,
    elevation: 6,
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    opacity: 0.95,
  },
});
