import React from "react";
import { Text as RNText } from "react-native";
import { t } from "./index";

/**
 * React Native's Text, but plain string children go through t(). Labels that
 * live in module-level constants (month names, menu items, block names) or in
 * saved data (shift types, page titles from the layout) are still Hebrew in
 * the code, so this translates them where they are drawn. t() leaves text it
 * does not know alone, so names the user typed are shown as typed.
 */
const tr = (c) => (typeof c === "string" ? t(c) : c);

const Text = React.forwardRef(function Text({ children, ...props }, ref) {
  const kids = Array.isArray(children) ? children.map(tr) : tr(children);
  return (
    <RNText ref={ref} {...props}>
      {kids}
    </RNText>
  );
});

export default Text;
