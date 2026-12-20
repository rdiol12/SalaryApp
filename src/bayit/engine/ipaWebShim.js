/**
 * Web .ipa apps inside Bayit's web view (IpaApps → WebRunner).
 *
 * Capacitor apps need nothing: without Capacitor's native script they run
 * as a web app, and Capacitor's own web versions of its plugins (storage,
 * camera through a file picker, …) take over.
 *
 * Cordova apps talk to their native side through
 * window.webkit.messageHandlers.cordova; CORDOVA_SHIM gives them one that
 * forwards to Bayit, and tells cordova.js the native side is ready (so
 * "deviceready" fires). answerCordova() answers the plugins Bayit can stand
 * in for; anything else gets an error, so the app's own error handling runs
 * instead of waiting forever.
 */
import { Linking, Platform } from "react-native";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";

export const CORDOVA_SHIM = `(function () {
  try {
    var w = window.webkit, mh = w && w.messageHandlers;
    if (mh && mh.cordova) return;
    var rn = mh && mh.ReactNativeWebView;
    var send = function (cmd) {
      var msg = JSON.stringify({ bayitCordova: cmd });
      if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(msg);
      else if (rn) rn.postMessage(msg);
    };
    var handlers = { cordova: { postMessage: send } };
    if (rn) handlers.ReactNativeWebView = rn;
    try {
      Object.defineProperty(window, "webkit", { configurable: true, value: { messageHandlers: handlers } });
    } catch (e) {
      try { mh.cordova = handlers.cordova; } catch (e2) {}
    }
    window.__bayitCordovaReply = function (id, status, message, keep) {
      try { window.cordova.require("cordova/exec").nativeCallback(id, status, message, keep); } catch (e) {}
    };
    var tries = 0;
    var ready = function () {
      try {
        if (window.cordova && window.cordova.require) {
          window.cordova.require("cordova/channel").onNativeReady.fire();
          return true;
        }
      } catch (e) {}
      return false;
    };
    var start = function () {
      var t = setInterval(function () { if (ready() || ++tries > 60) clearInterval(t); }, 100);
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
    else start();
  } catch (e) {}
})(); true;`;

// Cordova's result codes.
const OK = 1;
const ERROR = 9;

let uuid = null;
const deviceId = () => (uuid = uuid || `bayit-${Math.random().toString(36).slice(2, 10)}`);

/**
 * One command from the app: [callbackId, service, action, args]. Resolves
 * with [status, message] or null (no answer needed).
 */
export async function answerCordova(cmd) {
  const [, service, action, args = []] = Array.isArray(cmd) ? cmd : [];
  switch (service) {
    case "Device":
      return [OK, { platform: "iOS", version: String(Platform.Version), model: "iPhone", manufacturer: "Apple", uuid: deviceId(), cordova: "7.0.0", isVirtual: false, serial: "unknown" }];
    case "StatusBar":
    case "SplashScreen":
    case "CDVSplashScreen":
    case "Keyboard":
    case "CDVOrientation":
    case "ScreenOrientation":
    case "Badge":
      return [OK, null];
    case "NetworkStatus":
      return [OK, "unknown"];
    case "Clipboard":
      if (action === "copy") {
        await Clipboard.setStringAsync(String(args[0] ?? ""));
        return [OK, null];
      }
      if (action === "paste") return [OK, await Clipboard.getStringAsync()];
      return [ERROR, "not available in Bayit"];
    case "Vibration":
      try {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      } catch {}
      return [OK, null];
    case "InAppBrowser":
      if (action === "open" && args[0]) Linking.openURL(String(args[0])).catch(() => {});
      return [OK, { type: "exit" }];
    case "Notification":
      // dialogs: answered by the web view's own alert()/confirm() instead
      return [ERROR, "not available in Bayit"];
    default:
      return [ERROR, `${service} is not available in Bayit`];
  }
}

/** JS that hands an answer back to the app's cordova.js. */
export const cordovaReplyJs = (id, status, message) =>
  `window.__bayitCordovaReply && window.__bayitCordovaReply(${JSON.stringify(id)}, ${status}, ${JSON.stringify(message ?? null)}, false); true;`;
