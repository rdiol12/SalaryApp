import { pushHistory, dropThrough, describeWhen, describeVersion, MAX_HISTORY } from "../history.js";
import { isSafeModeStart, CRASH_LIMIT } from "../safeMode.js";
import { DEFAULT_LAYOUT } from "../layout.js";

describe("layout history", () => {
  test("newest first, skips a repeat, keeps at most MAX_HISTORY", () => {
    let h = [];
    h = pushHistory(h, null, 1);
    h = pushHistory(h, { tabs: ["a"] }, 2);
    h = pushHistory(h, { tabs: ["a"] }, 3);
    expect(h.map((e) => e.at)).toEqual([2, 1]);
    for (let i = 0; i < 50; i++) h = pushHistory(h, { tabs: [String(i)] }, 10 + i);
    expect(h).toHaveLength(MAX_HISTORY);
    expect(h[0].layout.tabs).toEqual(["49"]);
  });

  test("dropThrough removes the entry and every newer one", () => {
    expect(dropThrough([{ at: 3 }, { at: 2 }, { at: 1 }], 1)).toEqual([{ at: 1 }]);
  });

  test("describes times and versions in Hebrew", () => {
    const now = new Date(2026, 11, 19, 14, 30).getTime();
    expect(describeWhen(now - 10000, now)).toBe("הרגע");
    expect(describeWhen(now - 5 * 60000, now)).toBe("לפני 5 דקות");
    expect(describeWhen(new Date(2026, 11, 19, 9, 5).getTime(), now)).toBe("היום 09:05");
    expect(describeWhen(new Date(2026, 11, 12, 9, 5).getTime(), now)).toBe("12.12 09:05");
    expect(describeVersion(null)).toBe("המסכים הרגילים");
    expect(describeVersion(DEFAULT_LAYOUT)).toBe("4 לשוניות: שנתי, חודשי, רשימה, לוח");
  });
});

describe("safe mode", () => {
  test("starts after CRASH_LIMIT short launches in a row", () => {
    expect(isSafeModeStart(null)).toBe(false);
    expect(isSafeModeStart("1")).toBe(false);
    expect(isSafeModeStart(String(CRASH_LIMIT))).toBe(true);
  });
});
