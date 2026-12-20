import { findWidgetCard, widgetCardOf } from "../widgetCard.js";
import { buildWidgetSnapshot } from "../../../apps/salary/utils/widgetData.js";

const layout = {
  tabs: ["a", "b"],
  pages: {
    a: { root: { id: "r", type: "scroll", children: [{ id: "x", type: "statCard", props: { label: "x", value: 1 } }] } },
    b: {
      root: {
        id: "r2",
        type: "scroll",
        children: [
          { id: "h", type: "statCard", hidden: true, props: { onWidget: true, label: "hidden", value: 1 } },
          { id: "c", type: "card", children: [{ id: "y", type: "statCard", props: { onWidget: true, label: "טיפים", value: "=month.custom.tips", format: "currency" } }] },
        ],
      },
    },
  },
};

test("finds the first visible marked card, inside cards too", () => {
  expect(findWidgetCard(layout).id).toBe("y");
  expect(findWidgetCard({ tabs: [], pages: {} })).toBe(null);
});

test("resolves the label and formats the value", () => {
  expect(widgetCardOf(layout, { month: { custom: { tips: 1234 } } })).toEqual({ label: "טיפים", value: `₪${(1234).toLocaleString()}` });
});

test("the snapshot carries the card only when there is one", () => {
  const cfg = { jobs: [{ id: "j", name: "a", settings: {} }], activeJobId: "j" };
  const now = new Date(2026, 11, 19, 10);
  expect(buildWidgetSnapshot(cfg, {}, null, now, null, { card: { label: "a", value: "1" } }).card).toEqual({ label: "a", value: "1" });
  expect("card" in buildWidgetSnapshot(cfg, {}, null, now)).toBe(false);
});
