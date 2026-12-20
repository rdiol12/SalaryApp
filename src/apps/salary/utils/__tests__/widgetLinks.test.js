import { viewFromUrl } from "../widgetLinks.js";

describe("widget open links", () => {
  test("names a screen", () => {
    expect(viewFromUrl("salarypro://open?view=calendar")).toBe("calendar");
    expect(viewFromUrl("salarypro://open?view=stats")).toBe("stats");
  });
  test("defaults to the monthly summary", () => {
    expect(viewFromUrl("salarypro://open")).toBe("stats");
    expect(viewFromUrl("salarypro://open?view=nope")).toBe("stats");
  });
  test("other links are not for it", () => {
    expect(viewFromUrl("salarypro://shift?action=shift-start")).toBeNull();
    expect(viewFromUrl(null)).toBeNull();
  });
});
