import { parseCalc, buildCalc } from "../calc.js";
import { runFormula } from "../formula.js";

test("round trips", () => {
  for (const c of [
    { a: "month.net", op: "-", b: 3000 },
    { a: "month.net", op: "/", b: "month.hours" },
    { a: "month.net", op: "%", b: 10 },
    { a: "month.custom.tips", op: "+", b: "month.net" },
  ]) {
    expect(parseCalc(buildCalc(c))).toEqual(c);
  }
});

test("other formulas are not simple calculations", () => {
  expect(parseCalc("=month.net")).toBe(null);
  expect(parseCalc('=if(goal.remaining > 0, "red", "green")')).toBe(null);
  expect(parseCalc("=round(month.net / month.hours, 1)")).toBe(null);
  expect(parseCalc("month.net - 1")).toBe(null);
});

test("the stored formula works", () => {
  const data = { month: { net: 5000, hours: 100 } };
  expect(runFormula(buildCalc({ a: "month.net", op: "%", b: 10 }).slice(1), data).value).toBe(500);
  expect(runFormula(buildCalc({ a: "month.net", op: "/", b: "month.hours" }).slice(1), data).value).toBe(50);
});
