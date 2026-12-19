import React from "react";
import { Ionicons as Base } from "@expo/vector-icons";
import { getLanguage } from "./index";

/**
 * Ionicons, with left/right arrows mirrored in English. The Hebrew screens
 * point "next" to the left (arrow-back) and "back" to the right; in English
 * those flip like the rest of the layout.
 */
const MIRROR = /-(back|forward)(-outline|-sharp|-circle(-outline)?)?$/;

function Ionicons({ name, ...props }) {
  let n = name;
  if (getLanguage() === "en" && typeof name === "string" && MIRROR.test(name)) {
    n = name.replace(MIRROR, (m, dir, rest = "") => `-${dir === "back" ? "forward" : "back"}${rest}`);
  }
  return <Base name={n} {...props} />;
}
Ionicons.glyphMap = Base.glyphMap;

export default Ionicons;
export { Ionicons };
