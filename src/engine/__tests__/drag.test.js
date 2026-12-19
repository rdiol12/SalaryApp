import { dropIndex, shiftFor } from "../editor/dragMath.js";

describe("drag to move", () => {
  const h = [50, 50, 100, 50];
  test("lands past each item once dragged over half of it", () => {
    expect(dropIndex(h, 0, 10)).toBe(0);
    expect(dropIndex(h, 0, 30)).toBe(1);
    expect(dropIndex(h, 0, 99)).toBe(1);
    expect(dropIndex(h, 0, 101)).toBe(2);
    expect(dropIndex(h, 0, 1000)).toBe(3);
    expect(dropIndex(h, 3, -60)).toBe(2);
    expect(dropIndex(h, 3, -1000)).toBe(0);
  });
  test("the items in between slide by the dragged item's height", () => {
    expect([0, 1, 2, 3].map((i) => shiftFor(i, 0, 2, 50))).toEqual([0, -50, -50, 0]);
    expect([0, 1, 2, 3].map((i) => shiftFor(i, 3, 1, 50))).toEqual([0, 50, 50, 0]);
  });
});
