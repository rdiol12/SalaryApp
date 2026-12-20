import { runFormula, checkFormula } from "../formula.js";
import { resolveProps } from "../dataContext.js";

const data = {
  month: { net: 5000, hours: 120.5, label: "דצמבר" },
  goal: { target: 10000, progress: 50, remaining: 5000 },
  user: { name: "רון" },
};
const v = (src) => runFormula(src, data).value;

describe("formulas", () => {
  test("math and precedence", () => {
    expect(v("1 + 2 * 3")).toBe(7);
    expect(v("(1 + 2) * 3")).toBe(9);
    expect(v("-month.net + 100")).toBe(-4900);
    expect(v("10 % 4")).toBe(2);
    expect(v("month.net - 3000")).toBe(2000);
    expect(v("month.net / 0")).toBe(0);
  });

  test("comparisons, logic, ternary", () => {
    expect(v("month.net >= 5000")).toBe(true);
    expect(v("month.net > 5000 || goal.progress == 50")).toBe(true);
    expect(v("!(month.net > 1) && true")).toBe(false);
    expect(v("goal.progress >= 100 ? 'יעד!' : 'עוד'")).toBe("עוד");
  });

  test("functions", () => {
    expect(v("round(month.hours)")).toBe(121);
    expect(v("round(10 / 3, 2)")).toBe(3.33);
    expect(v("min(3, 1, 2) + max(4, 9)")).toBe(10);
    expect(v("sum(1, 2, 3) + avg(2, 4)")).toBe(9);
    expect(v("if(goal.progress >= 50, 'חצי', 'פחות')")).toBe("חצי");
    expect(v("abs(-2) + floor(2.7) + ceil(2.1)")).toBe(7);
  });

  test("strings join with +", () => {
    expect(v("'שלום ' + user.name")).toBe("שלום רון");
    expect(v('"נטו: " + round(month.net)')).toBe("נטו: 5000");
  });

  test("errors are reported, never thrown", () => {
    expect(runFormula("month.nope", data).error).toMatch(/month.nope/);
    expect(runFormula("1 +", data).error).toBeTruthy();
    expect(runFormula("eval(1)", data).error).toMatch(/eval/);
    expect(runFormula("constructor", data).error).toBeTruthy();
    expect(runFormula("(1 + 2", data).error).toMatch(/\)/);
    expect(runFormula("'abc", data).error).toBeTruthy();
    expect(runFormula("1 ; 2", data).error).toBeTruthy();
    expect(checkFormula("month.net * 2").ok).toBe(true);
    expect(checkFormula("").ok).toBe(false);
  });

  test("if only works out the branch it needs", () => {
    expect(v("if(true, 1, month.nope)")).toBe(1);
  });

  test("block props: formulas, plain paths, escapes, errors", () => {
    expect(
      resolveProps(
        { a: "=month.net", b: "=month.net - 1000", c: "==x", d: "plain", e: "=1 +", n: 5 },
        data,
      ),
    ).toEqual({ a: 5000, b: 4000, c: "=x", d: "plain", e: undefined, n: 5 });
  });
});
