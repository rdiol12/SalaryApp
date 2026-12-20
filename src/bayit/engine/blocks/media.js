/**
 * Blocks for mini apps (and any page): a picture, and a free HTML/CSS area.
 *
 * image — a photo from the gallery or a link to one (src, may be a formula
 *         such as =store.photo). With "store key" set, tapping it lets the
 *         user pick a new photo, kept in the mini app's store under that key.
 * html  — the user's own HTML and CSS, drawn in a frame with no network.
 *         See htmlPage.js for what the page gets and may ask for.
 */
import React, { useMemo } from "react";
import { View, Image, TouchableOpacity } from "react-native";
import Text from "../../../shared/i18n/Text";
import Ionicons from "../../../shared/i18n/Ionicons";
import { registerBlock } from "../registry.js";
import { darkTheme as T, flip } from "../../../shared/theme.js";
import { newBlockId } from "./basic.js";
import { scriptDataOf } from "./script.js";
import { htmlBlockPage, htmlMessageToAction } from "../htmlPage.js";
import HtmlFrame from "./HtmlFrame";
import { t, isRTL } from "../../../shared/i18n";

function ImageBlock({ src, storeKey, height, round, engine }) {
  const store = engine?.miniApp?.getStore?.() || {};
  const uri = (typeof src === "string" && src) || (storeKey && store[storeKey]) || null;
  const h = Number(height) > 0 ? Number(height) : 180;
  const pick = storeKey ? () => engine.runAction({ action: "pickImage", args: { key: storeKey } }) : null;
  const body = uri ? (
    <Image source={{ uri }} style={{ width: "100%", height: h, borderRadius: round ? T.radiusLg : T.radiusSm }} resizeMode="cover" />
  ) : (
    <View
      style={{
        height: h,
        borderRadius: T.radiusMd,
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: T.border,
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        backgroundColor: T.cardBg,
      }}
    >
      <Ionicons name="image-outline" size={28} color={T.textSecondary} />
      <Text style={{ color: T.textSecondary, fontSize: 13 }}>{pick ? t("הקישו לבחירת תמונה") : t("אין תמונה")}</Text>
    </View>
  );
  return pick ? (
    <TouchableOpacity onPress={pick} activeOpacity={0.8}>
      {body}
    </TouchableOpacity>
  ) : (
    body
  );
}

function HtmlBlock({ html, height, engine }) {
  const store = engine?.miniApp?.getStore?.() || {};
  const storeKey = JSON.stringify(store);
  const d = engine?.data;
  const dataKey = d ? [d.month.key, d.month.net, d.month.hours, d.today.hours, d.shift.running].join("|") : "";
  const page = useMemo(
    () =>
      htmlBlockPage(html, {
        data: engine ? scriptDataOf(engine) : {},
        store,
        colors: { text: T.text, accent: T.accent, cardBg: T.cardBg, bg: T.bg },
        rtl: isRTL(),
      }),
    [html, dataKey, storeKey],
  );
  const onMessage = (text) => {
    const spec = htmlMessageToAction(text);
    if (spec && engine) engine.runAction(spec);
  };
  const h = Number(height) > 0 ? Number(height) : 240;
  return (
    <View style={{ height: h, borderRadius: T.radiusMd, overflow: "hidden" }}>
      <HtmlFrame html={page} height={h} onMessage={onMessage} />
    </View>
  );
}

export const EXAMPLE_HTML = `<style>
  .box { background: var(--card); border-radius: 16px; padding: 16px; text-align: center; }
  .big { font-size: 34px; font-weight: 800; color: var(--accent); }
  button { background: var(--accent); color: #fff; border: 0; border-radius: 12px; padding: 10px 18px; font-size: 16px; }
</style>
<div class="box">
  <div>{label}</div>
  <div class="big" id="net"></div>
  <button onclick="app.send('haptic', { style: 'success' })">{button}</button>
</div>
<script>
  document.getElementById("net").textContent = "₪" + Math.round(app.data.month.net).toLocaleString();
</script>`;

registerBlock("image", {
  component: ImageBlock,
  group: "basic",
  label: "תמונה",
  fields: [
    { key: "storeKey", label: "שמירה בשם (לבחירת תמונה בלחיצה)", type: "text" },
    { key: "src", label: "קישור לתמונה", type: "text" },
    { key: "height", label: "גובה", type: "number" },
    { key: "round", label: "פינות מעוגלות", type: "boolean" },
  ],
  create: () => ({ id: newBlockId(), type: "image", props: { storeKey: "photo", height: 180, round: true } }),
});

registerBlock("html", {
  component: HtmlBlock,
  group: "custom",
  label: "HTML ו-CSS",
  describe: () => t("HTML ו-CSS"),
  fields: [
    { key: "html", label: "קוד HTML", type: "code" },
    { key: "height", label: "גובה", type: "number" },
  ],
  create: () => ({ id: newBlockId(), type: "html", props: {
      html: EXAMPLE_HTML.replace("{label}", t("נטו החודש")).replace("{button}", isRTL() ? "לחצו" : "Tap me"),
      height: 200,
    } }),
});
