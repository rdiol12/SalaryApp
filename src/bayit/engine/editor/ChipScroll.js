/**
 * A horizontal row of chips. In Hebrew the row runs right to left
 * (row-reverse), so its first chips sit at the far end of the scroll
 * content: start scrolled to that end, or they open out of view.
 */
import React, { useRef } from "react";
import { ScrollView } from "react-native";
import { isRTL } from "../../../shared/i18n";

export default function ChipScroll({ children, contentContainerStyle }) {
  const ref = useRef(null);
  const placed = useRef(false);
  return (
    <ScrollView
      ref={ref}
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={contentContainerStyle}
      onContentSizeChange={() => {
        if (placed.current || !isRTL()) return;
        placed.current = true;
        ref.current?.scrollToEnd({ animated: false });
      }}
    >
      {children}
    </ScrollView>
  );
}
