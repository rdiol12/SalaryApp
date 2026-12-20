/**
 * The page the html block draws: the user's HTML inside a frame that can't
 * reach the network. It gets the live values as `app.data` and the mini
 * app's store as `app.store`, and can ask the app for a few safe things
 * with app.send(action, args). Pure.
 */

// What a page may ask for. Changes to shifts or settings stay with scripts,
// which have the confirm/undo safeguards.
export const HTML_ACTIONS = ["goToPage", "haptic", "setStore", "share", "notify", "openMiniApp", "closeMiniApp", "openAddShift", "openUrl"];

const CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob: file:; font-src data:; media-src data: blob: file:";

const safeJson = (v) => JSON.stringify(v ?? null).replace(/</g, "\\u003c");

export function htmlBlockPage(userHtml, { data = {}, store = {}, colors = {}, rtl = true } = {}) {
  return `<!DOCTYPE html>
<html dir="${rtl ? "rtl" : "ltr"}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<style>
  html, body { margin: 0; padding: 0; background: transparent; color: ${colors.text || "#2B2F33"};
    font-family: -apple-system, system-ui, Roboto, sans-serif; }
  :root { --accent: ${colors.accent || "#3E8ED0"}; --text: ${colors.text || "#2B2F33"};
    --card: ${colors.cardBg || "#FFFFFF"}; --bg: ${colors.bg || "#F1F4F7"}; }
</style>
<script>
  window.app = {
    data: ${safeJson(data)},
    store: ${safeJson(store)},
    send: function (action, args) {
      var text = JSON.stringify({ action: String(action), args: args || {} });
      if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(text);
      else window.parent.postMessage(text, "*");
    },
  };
</script>
</head><body>
${String(userHtml || "")}
</body></html>`;
}

/** A message from the page, as an action spec, or null when not allowed. */
export function htmlMessageToAction(text) {
  let msg;
  try {
    msg = JSON.parse(text);
  } catch {
    return null;
  }
  if (!msg || !HTML_ACTIONS.includes(msg.action)) return null;
  return { action: msg.action, args: msg.args && typeof msg.args === "object" ? msg.args : {} };
}
