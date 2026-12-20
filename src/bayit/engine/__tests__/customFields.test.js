import { makeFieldKey, addCustomField, removeCustomField, getCustomFields, sumCustom } from "../customFields.js";
import { buildDataContext } from "../dataContext.js";
import { runFormula } from "../formula.js";

test("keys: known names, english words, fallbacks, no clashes", () => {
  expect(makeFieldKey("טיפים")).toBe("tips");
  expect(makeFieldKey('ק"מ')).toBe("km");
  expect(makeFieldKey("Parking fee")).toBe("parking_fee");
  expect(makeFieldKey("משהו אחר")).toBe("f1");
  expect(makeFieldKey("טיפים", [{ key: "tips" }])).toBe("tips1");
});

test("add, remove and clean the list", () => {
  let list = addCustomField([], "טיפים", "currency");
  list = addCustomField(list, "קילומטרים");
  expect(list).toEqual([
    { key: "tips", label: "טיפים", kind: "currency" },
    { key: "km", label: "קילומטרים", kind: "number" },
  ]);
  expect(addCustomField(list, "  ")).toBe(list);
  expect(removeCustomField(list, "tips").map((f) => f.key)).toEqual(["km"]);
  expect(getCustomFields({ customFields: [{ key: "bad key" }, { key: "km", kind: "x" }] })).toEqual([
    { key: "km", label: "km", kind: "number" },
  ]);
});

test("month totals in formulas", () => {
  const fields = [{ key: "tips", label: "טיפים", kind: "currency" }];
  const shifts = [{ date: "2026-12-01", custom: { tips: "50" } }, { date: "2026-12-02", custom: { tips: "20.5" } }, { date: "2026-12-03" }];
  expect(sumCustom(shifts, fields)).toEqual({ tips: 70.5 });
  const data = buildDataContext({
    config: { customFields: fields },
    shifts: { "2026-12-19": { custom: { tips: "12" } } },
    getFilteredShifts: () => shifts,
    now: new Date(2026, 11, 19),
  });
  expect(runFormula("month.custom.tips * 2", data).value).toBe(141);
  expect(runFormula("today.custom.tips", data).value).toBe(12);
});
