/**
 * Links the home screen widget opens when tapped outside its buttons:
 *   salarypro://open?view=stats
 * (Start/end shift buttons use salarypro://shift?..., see shiftShortcuts.js.)
 */
export const WIDGET_VIEWS = ["yearly", "stats", "list", "calendar"];

/** The screen a widget link asks for, or null for any other URL. */
export const viewFromUrl = (url) => {
  if (typeof url !== "string") return null;
  const m = url.match(/^[a-z][a-z0-9+.-]*:\/\/+open\/?(?:\?(.*))?$/i);
  if (!m) return null;
  const params = {};
  (m[1] || "").split("&").forEach((pair) => {
    const [k, v = ""] = pair.split("=");
    if (k) params[decodeURIComponent(k)] = decodeURIComponent(v);
  });
  return WIDGET_VIEWS.includes(params.view) ? params.view : "stats";
};
