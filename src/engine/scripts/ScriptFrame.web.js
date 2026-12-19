/**
 * Web version of the script sandbox: a hidden iframe with only
 * "allow-scripts", so it has its own origin and can't reach the app's.
 */
import React, { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { SANDBOX_HTML } from "./sandboxHtml.js";

const ScriptFrame = forwardRef(function ScriptFrame({ onMessage }, ref) {
  const frame = useRef(null);
  useImperativeHandle(ref, () => ({
    post: (text) => frame.current?.contentWindow?.postMessage(text, "*"),
  }));
  useEffect(() => {
    const handler = (e) => {
      if (e.source === frame.current?.contentWindow && typeof e.data === "string") onMessage(e.data);
    };
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, [onMessage]);
  return React.createElement("iframe", {
    ref: frame,
    srcDoc: SANDBOX_HTML,
    sandbox: "allow-scripts",
    title: "script-sandbox",
    style: { display: "none" },
  });
});

export default ScriptFrame;
