import {
  SANDBOX_SCREENS,
  usesSandboxScreen,
  sandboxScreenOn,
  anySandboxScreenOn,
  allSandboxScreensOff,
  setSandboxSafeMode,
} from "../sandboxScreenList.js";

afterEach(() => setSandboxSafeMode(false));

describe("sandbox screens are the default (plan phase 6)", () => {
  it("draws every sandbox screen when no switch was touched", () => {
    SANDBOX_SCREENS.forEach((m) => {
      expect(usesSandboxScreen({}, m.key)).toBe(true);
      expect(usesSandboxScreen(undefined, m.key)).toBe(true);
    });
    expect(anySandboxScreenOn({})).toBe(true);
  });

  it("keeps the old screen only for a switch turned off", () => {
    const config = { sandboxScreens: { list: false, calendar: true } };
    expect(usesSandboxScreen(config, "list")).toBe(false);
    expect(usesSandboxScreen(config, "calendar")).toBe(true);
    expect(usesSandboxScreen(config, "settings")).toBe(true);
  });

  it("draws the old screens in safe mode, without changing the switches", () => {
    setSandboxSafeMode(true);
    SANDBOX_SCREENS.forEach((m) => expect(usesSandboxScreen({}, m.key)).toBe(false));
    expect(sandboxScreenOn({}, "list")).toBe(true);
    setSandboxSafeMode(false);
    expect(usesSandboxScreen({}, "list")).toBe(true);
  });

  it("can turn every sandbox screen off at once", () => {
    const config = { sandboxScreens: allSandboxScreensOff() };
    SANDBOX_SCREENS.forEach((m) => expect(usesSandboxScreen(config, m.key)).toBe(false));
    expect(anySandboxScreenOn(config)).toBe(false);
  });
});
