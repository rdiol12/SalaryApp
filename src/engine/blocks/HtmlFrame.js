/**
 * A WebView that draws a user's own HTML/CSS (the html block). It loads
 * only that inline page: no network (see htmlBlockPage's CSP), no
 * navigation. Messages from the page go to onMessage as text.
 */
import React from "react";
import { WebView } from "react-native-webview";

export default function HtmlFrame({ html, height, onMessage }) {
  return (
    <WebView
      source={{ html }}
      style={{ height, backgroundColor: "transparent" }}
      originWhitelist={["*"]}
      javaScriptEnabled
      scrollEnabled
      onMessage={(e) => onMessage?.(e.nativeEvent.data)}
      onShouldStartLoadWithRequest={(req) => /^(about:|data:)/.test(req.url)}
      setSupportMultipleWindows={false}
      cacheEnabled={false}
    />
  );
}
