/**
 * Screens in a QR code, fully offline: the layout file (share.js) is
 * compressed, written as base64 after a short prefix, and drawn as a QR
 * code. The other phone scans it with its camera and gets the same file.
 *
 * A QR code holds about 2.9 KB, so big layouts don't fit; then the user is
 * told to share a file instead.
 */
import qrcode from "qrcode-generator";
import { deflateSync, inflateSync, strToU8, strFromU8 } from "fflate";

export const QR_PREFIX = "SALARYAPP-SCREENS:1:";
// Byte-mode capacity of the largest QR code at the lowest error level is
// 2953 bytes; keep a little room.
export const QR_MAX_CHARS = 2900;

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

export function toBase64(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    out += B64[a >> 2] + B64[((a & 3) << 4) | ((b ?? 0) >> 4)];
    out += b === undefined ? "=" : B64[((b & 15) << 2) | ((c ?? 0) >> 6)];
    out += c === undefined ? "=" : B64[c & 63];
  }
  return out;
}

export function fromBase64(text) {
  const clean = String(text).replace(/[^A-Za-z0-9+/]/g, "");
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let n = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const v = [0, 1, 2, 3].map((k) => (i + k < clean.length ? B64.indexOf(clean[i + k]) : -1));
    out[n++] = (v[0] << 2) | (v[1] >> 4);
    if (v[2] >= 0) out[n++] = ((v[1] & 15) << 4) | (v[2] >> 2);
    if (v[3] >= 0) out[n++] = ((v[2] & 3) << 6) | v[3];
  }
  return out.slice(0, n);
}

/** The text to put in a QR code for a layout file, or null if too big. */
export function encodeLayoutQr(file) {
  const text = QR_PREFIX + toBase64(deflateSync(strToU8(JSON.stringify(file)), { level: 9 }));
  return text.length <= QR_MAX_CHARS ? text : null;
}

/** True when scanned text looks like one of ours. */
export const isLayoutQr = (text) => typeof text === "string" && text.startsWith(QR_PREFIX);

/** The layout file's JSON text from a scanned code. Throws on bad codes. */
export function decodeLayoutQr(text) {
  if (!isLayoutQr(text)) throw new Error("not a screens code");
  return strFromU8(inflateSync(fromBase64(text.slice(QR_PREFIX.length))));
}

/** The QR code's modules as rows of booleans (true = dark). */
export function qrMatrix(text) {
  const qr = qrcode(0, "L");
  qr.addData(text, "Byte");
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => qr.isDark(r, c)));
}
