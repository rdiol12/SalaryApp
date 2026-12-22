import { withOpened, setActiveAppId, activeAppId } from "../activeApp.js";

describe("open apps", () => {
  it("puts the opened app last, once", () => {
    expect(withOpened([], "a")).toEqual(["a"]);
    expect(withOpened(["a", "b"], "a")).toEqual(["b", "a"]);
  });
  it("closes the built app used longest ago past the limit, never the salary app", () => {
    expect(withOpened(["a", "salary", "b", "c", "d"], "e")).toEqual(["salary", "b", "c", "d", "e"]);
    expect(withOpened(["salary", "a", "b", "c", "d"], "salary")).toEqual(["a", "b", "c", "d", "salary"]);
    expect(withOpened(["a", "b"], "c", 2)).toEqual(["b", "c"]);
  });
  it("remembers the app on screen", () => {
    setActiveAppId("x");
    expect(activeAppId()).toBe("x");
    setActiveAppId(undefined);
    expect(activeAppId()).toBe(null);
  });
});
