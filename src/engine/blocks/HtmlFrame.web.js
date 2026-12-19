/** Web version of HtmlFrame: a sandboxed iframe (scripts only, own origin). */
import React, { useEffect, useRef } from "react";

export default function HtmlFrame({ html, height, onMessage }) {
  const frame = useRef(null);
  useEffect(() => {
    const handler = (e) => {
      if (e.source === frame.current?.contentWindow && typeof e.data === "string") onMessage?.(e.data);
    };
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, [onMessage]);
  return React.createElement("iframe", {
    ref: frame,
    srcDoc: html,
    sandbox: "allow-scripts",
    title: "html-block",
    style: { width: "100%", height, border: 0, background: "transparent" },
  });
}
