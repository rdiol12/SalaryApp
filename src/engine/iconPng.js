/**
 * A plain home screen icon drawn in JavaScript, for when the phone can't
 * draw the emoji icon (web, or an older build): the mini app's color, a
 * soft diagonal shade, and a white ring. Returns a PNG as base64. Pure.
 */
import { zlibSync } from "fflate";

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const u32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];

function chunk(type, data) {
  const typeBytes = [...type].map((ch) => ch.charCodeAt(0));
  const body = new Uint8Array(typeBytes.length + data.length);
  body.set(typeBytes, 0);
  body.set(data, typeBytes.length);
  return [...u32(data.length), ...body, ...u32(crc32(body))];
}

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

/** Encodes RGBA pixels (Uint8Array, width*height*4) as a PNG. */
export function encodePng(width, height, rgba) {
  const raw = new Uint8Array((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  }
  const ihdr = new Uint8Array([...u32(width), ...u32(height), 8, 6, 0, 0, 0]);
  const bytes = [
    137, 80, 78, 71, 13, 10, 26, 10,
    ...chunk("IHDR", ihdr),
    ...chunk("IDAT", zlibSync(raw)),
    ...chunk("IEND", new Uint8Array(0)),
  ];
  return new Uint8Array(bytes);
}

const hexToRgb = (hex) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  const n = parseInt(m ? m[1] : "3E8ED0", 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** The plain icon as base64 PNG. */
export function plainIconBase64(color, size = 180) {
  const [r, g, b] = hexToRgb(color);
  const px = new Uint8Array(size * size * 4);
  const c = (size - 1) / 2;
  const outer = size * 0.3;
  const inner = size * 0.2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const shade = 1.12 - ((x + y) / (2 * size)) * 0.3;
      let pr = Math.min(255, r * shade);
      let pg = Math.min(255, g * shade);
      let pb = Math.min(255, b * shade);
      const d = Math.hypot(x - c, y - c);
      // A white ring, softened at its edges.
      const ring = Math.max(0, Math.min(1, outer - d + 0.5, d - inner + 0.5));
      if (ring > 0) {
        pr += (255 - pr) * ring;
        pg += (255 - pg) * ring;
        pb += (255 - pb) * ring;
      }
      const i = (y * size + x) * 4;
      px[i] = pr;
      px[i + 1] = pg;
      px[i + 2] = pb;
      px[i + 3] = 255;
    }
  }
  return toBase64(encodePng(size, size, px));
}
