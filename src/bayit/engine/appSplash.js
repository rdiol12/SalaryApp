/**
 * An app's own splash screen: what shows while בית starts straight into the
 * app (from its home screen icon), instead of בית's.
 *
 * An app gives one in app.json:
 *   "splash": { "image": "splash.png", "backgroundColor": "#101820", "resizeMode": "contain" }
 * image is a picture in the app's folder (apps/<id>/), or a data: URI.
 * With no "splash", a splash.png in the app's folder is used. With neither,
 * the splash is the app's icon on its color.
 */

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const MODES = ["contain", "cover", "stretch", "center"];
/** Default file looked for in the app's folder. */
export const SPLASH_FILE = "splash.png";

/** A splash as an app wrote it, checked; null when it has nothing usable. */
export function cleanSplash(src) {
  if (!src || typeof src !== "object" || Array.isArray(src)) return null;
  const out = {};
  const image = typeof src.image === "string" ? src.image.trim() : "";
  if (/^data:image\/(png|jpe?g|gif|webp);base64,[a-z0-9+/=\s]+$/i.test(image)) out.image = image.replace(/\s+/g, "");
  // A file in the app's own folder: no going up, no absolute paths.
  else if (image && !image.includes("..") && !/^[a-z][a-z0-9+.-]*:/i.test(image) && !image.startsWith("/")) out.image = image.replace(/^\.\//, "");
  if (typeof src.backgroundColor === "string" && HEX.test(src.backgroundColor.trim())) out.backgroundColor = src.backgroundColor.trim();
  if (MODES.includes(src.resizeMode)) out.resizeMode = src.resizeMode;
  return Object.keys(out).length ? out : null;
}

/** Where a splash image lives: a data: URI as is, a file under the app's folder. */
export function splashImageUri(image, appDir) {
  if (!image) return null;
  if (image.startsWith("data:")) return image;
  return appDir ? `${appDir}${image}` : null;
}
