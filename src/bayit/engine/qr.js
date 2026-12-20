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

// ---- Apps in QR codes --------------------------------------------------------
// An app file (miniApps.buildMiniAppFile) is usually 3 to 5 KB once
// compressed, more than one code holds, so it is cut into parts. The sharing
// phone shows the parts one after another; the scanning phone keeps every
// part it sees, in any order, until it has them all. Still fully offline.
//
// Each part: BAYIT-APP:1:<set id>:<part>/<count>:<base64 piece>

export const APP_QR_PREFIX = "BAYIT-APP:1:";
// Smaller codes are easier to read off another phone's screen.
export const APP_QR_PART_CHARS = 900;
// About 60 KB of compressed app. Bigger apps go as a file.
export const APP_QR_MAX_PARTS = 70;

const PART = /^BAYIT-APP:1:([a-z0-9]{1,8}):(\d{1,3})\/(\d{1,3}):([A-Za-z0-9+/=]*)$/;

/** True when scanned text is a part of an app code. */
export const isAppQr = (text) => typeof text === "string" && text.startsWith(APP_QR_PREFIX);

/**
 * The codes for an app file: an array of texts, one per QR code, or null
 * when the app is too big for codes.
 */
export function encodeAppQr(file, { partChars = APP_QR_PART_CHARS, id } = {}) {
  const data = toBase64(deflateSync(strToU8(JSON.stringify(file)), { level: 9 }));
  const count = Math.max(1, Math.ceil(data.length / partChars));
  if (count > APP_QR_MAX_PARTS) return null;
  const setId = id || Math.random().toString(36).slice(2, 8) || "a";
  return Array.from({ length: count }, (_, i) =>
    `${APP_QR_PREFIX}${setId}:${i + 1}/${count}:${data.slice(i * partChars, (i + 1) * partChars)}`,
  );
}

/** One part's fields, or null when the text isn't a good part. */
export function parseAppQrPart(text) {
  const m = PART.exec(String(text || ""));
  if (!m) return null;
  const part = Number(m[2]);
  const count = Number(m[3]);
  if (!count || count > APP_QR_MAX_PARTS || part < 1 || part > count) return null;
  return { id: m[1], part, count, data: m[4] };
}

/**
 * Collects scanned parts. add(text) answers:
 *   { wrong: true }                    not an app code
 *   { got, count }                     still missing parts
 *   { done: true, got, count, text }   text = the app file's JSON
 * Parts of another app (a new set id) start over.
 */
export function createAppQrCollector() {
  let id = null;
  let parts = [];
  return {
    add(text) {
      const p = parseAppQrPart(text);
      if (!p) return { wrong: true };
      if (p.id !== id || parts.length !== p.count) {
        id = p.id;
        parts = new Array(p.count).fill(null);
      }
      parts[p.part - 1] = p.data;
      const got = parts.filter((x) => x !== null).length;
      if (got < p.count) return { got, count: p.count };
      return { done: true, got, count: p.count, text: strFromU8(inflateSync(fromBase64(parts.join("")))) };
    },
    reset() {
      id = null;
      parts = [];
    },
  };
}
