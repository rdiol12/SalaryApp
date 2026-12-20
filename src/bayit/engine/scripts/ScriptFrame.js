/**
 * The hidden WebView user scripts run in (see sandboxHtml.js). It loads
 * only the inline sandbox page and refuses to navigate anywhere else.
 */
import React, { forwardRef, useImperativeHandle, useRef } from "react";
import { View } from "react-native";
import { WebView } from "react-native-webview";
import { SANDBOX_HTML } from "./sandboxHtml.js";

const ScriptFrame = forwardRef(function ScriptFrame({ onMessage }, ref) {
  const webview = useRef(null);
  useImperativeHandle(ref, () => ({
    post: (text) => webview.current?.postMessage(text),
  }));
  return (
    <View pointerEvents="none" style={{ position: "absolute", width: 1, height: 1, opacity: 0 }}>
      <WebView
        ref={webview}
        source={{ html: SANDBOX_HTML }}
        originWhitelist={["*"]}
        javaScriptEnabled
        onMessage={(e) => onMessage(e.nativeEvent.data)}
        onShouldStartLoadWithRequest={(req) => /^(about:|data:)/.test(req.url)}
        setSupportMultipleWindows={false}
        cacheEnabled={false}
        // The phone ended this page's process (memory, a crash): load it
        // again; ScriptHost starts what was running in it.
        onContentProcessDidTerminate={() => webview.current?.reload()}
        onRenderProcessGone={() => webview.current?.reload()}
      />
    </View>
  );
});

export default ScriptFrame;
