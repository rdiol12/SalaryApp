jest.mock("react-native", () => ({ Platform: { OS: "ios", Version: "26.1" }, Linking: { openURL: jest.fn(() => Promise.resolve()) } }));
jest.mock("expo-clipboard", () => ({ setStringAsync: jest.fn(async () => {}), getStringAsync: jest.fn(async () => "copied") }));
jest.mock("expo-haptics", () => ({ notificationAsync: jest.fn(), NotificationFeedbackType: { Warning: "w" } }));
import { answerCordova, cordovaReplyJs, CORDOVA_SHIM } from "../ipaWebShim.js";

describe("cordova stand-ins", () => {
  test("device info and no-op plugins answer OK", async () => {
    const [status, info] = await answerCordova(["cb1", "Device", "getDeviceInfo", []]);
    expect(status).toBe(1);
    expect(info.platform).toBe("iOS");
    expect(await answerCordova(["cb2", "StatusBar", "hide", []])).toEqual([1, null]);
  });

  test("clipboard goes to the phone's clipboard", async () => {
    expect(await answerCordova(["cb3", "Clipboard", "paste", []])).toEqual([1, "copied"]);
  });

  test("unknown plugins get an error, not silence", async () => {
    const [status] = await answerCordova(["cb4", "Camera", "takePicture", []]);
    expect(status).toBe(9);
  });

  test("the reply and the shim are plain scripts", () => {
    expect(cordovaReplyJs("cb1", 1, { a: 1 })).toContain('__bayitCordovaReply("cb1", 1, {"a":1}, false)');
    expect(() => new Function(CORDOVA_SHIM)).not.toThrow();
  });
});
