import React from "react";
import { Text as RNText, StyleSheet } from "react-native";
import { getTextOverride } from "../constants/theme.js";
import { t } from "./index";

/**
 * React Native's Text, but plain string children go through t(). Labels that
 * live in module-level constants (month names, menu items, block names) or in
 * saved data (shift types, page titles from the layout) are still Hebrew in
 * the code, so this translates them where they are drawn. t() leaves text it
 * does not know alone, so names the user typed are shown as typed.
 */
const tr = (c) => (typeof c === "string" ? t(c) : c);

// A mini app's font and text size (see engine/miniAppTheme.js).
const withTextOverride = (style) => {
  const o = getTextOverride();
  if (!o) return style;
  const flat = StyleSheet.flatten(style) || {};
  const out = { ...flat };
  if (o.fontFamily && !flat.fontFamily) out.fontFamily = o.fontFamily;
  if (o.textScale !== 1) {
    out.fontSize = Math.round((flat.fontSize || 14) * o.textScale * 10) / 10;
    if (flat.lineHeight) out.lineHeight = Math.round(flat.lineHeight * o.textScale);
  }
  return out;
};

const Text = React.forwardRef(function Text({ children, style, ...props }, ref) {
  const kids = Array.isArray(children) ? children.map(tr) : tr(children);
  return (
    <RNText ref={ref} style={withTextOverride(style)} {...props}>
      {kids}
    </RNText>
  );
});

export default Text;
