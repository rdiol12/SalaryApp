/**
 * Swift-only Apple frameworks for apps in "האפליקציות שלי": CryptoKit and
 * Apple Intelligence (Foundation Models) can't be reached through the
 * Objective-C bridge, so SalaryApp compiles them in once
 * (modules/native-plugins/ios/SwiftKit.swift) and apps call them by name:
 *   import { swift } from "salaryapp";
 *   const { hex } = await swift.crypto.sha256("hello");
 * Android has the same crypto calls (SwiftKit.kt), with the same formats.
 * Nothing leaves the phone, so no permission is asked.
 */
import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo-modules-core";
import { t } from "../../../shared/i18n";

const onPhone = Platform.OS === "ios" || Platform.OS === "android";
const Native = onPhone ? requireOptionalNativeModule("NativePlugins") : null;

export const SWIFT_NAMES = [
  "crypto.sha256", "crypto.sha384", "crypto.sha512", "crypto.hmac", "crypto.random",
  "crypto.seal", "crypto.open", "crypto.chachaSeal", "crypto.chachaOpen",
  "crypto.signingKey", "crypto.sign", "crypto.verify",
  "crypto.agreementKey", "crypto.agree",
  "ai.status", "ai.respond",
];
const MAX_TEXT = 5 * 1024 * 1024;

const value = (v, key) => {
  if (v == null) return null;
  if (typeof v === "string") {
    if (v.length > MAX_TEXT) throw new Error(t("{0} ארוך מדי", key));
    return v;
  }
  if (typeof v === "number" || typeof v === "boolean") return v;
  if (typeof v === "object" && !Array.isArray(v) && typeof v.base64 === "string") {
    if (v.base64.length > MAX_TEXT) throw new Error(t("{0} ארוך מדי", key));
    return { base64: v.base64 };
  }
  throw new Error(t("{0}: צריך טקסט או { base64 }", key));
};

/** Checks one call from an app: a known name and plain values. Pure. */
export function cleanSwiftRequest(args = {}) {
  const name = String(args.name || "");
  if (!SWIFT_NAMES.includes(name)) throw new Error(t("אין קריאת Swift בשם {0}", name));
  const out = {};
  const given = args.args && typeof args.args === "object" && !Array.isArray(args.args) ? args.args : {};
  for (const k of Object.keys(given).slice(0, 12)) {
    if (!/^[A-Za-z]{1,20}$/.test(k)) continue;
    const v = value(given[k], k);
    if (v !== null) out[k] = v;
  }
  return { name, args: out };
}

export async function runSwift(req) {
  if (!onPhone) throw new Error(t("קריאות Swift עובדות רק בטלפון"));
  if (!Native || typeof Native.swift !== "function") {
    throw new Error(t("צריך גרסה חדשה של SalaryApp פעם אחת, עם קריאות Swift"));
  }
  if (req.name.startsWith("ai.") && Platform.OS !== "ios") {
    if (req.name === "ai.status") return { available: false, reason: "iPhoneOnly" };
    throw new Error(t("Apple Intelligence עובד רק באייפון"));
  }
  return Native.swift(req.name, req.args);
}
