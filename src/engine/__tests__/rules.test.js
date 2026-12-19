import { ruleToCode } from "../rules.js";

// Runs generated code the way the sandbox does, with a fake api.
const run = (code, data = {}, store = {}) => {
  const calls = [];
  const api = {
    data,
    alert: (m) => calls.push(["alert", m]),
    goTo: (p) => calls.push(["goTo", p]),
    setSetting: (k, v) => calls.push(["setSetting", k, v]),
    storage: { get: (k) => store[k], set: (k, v) => (store[k] = v) },
  };
  // eslint-disable-next-line no-new-func
  const result = new Function("api", code)(api);
  return { calls, result, store };
};

test("message with live values", () => {
  const { calls } = run(ruleToCode({ do: "alert", message: 'הרווחת {month.net} ב-{month.hours} שעות "יופי"' }), { month: { net: 1234.567, hours: 8 } });
  expect(calls).toEqual([["alert", 'הרווחת 1234.57 ב-8 שעות "יופי"']]);
});

test("open a screen, set a goal, count", () => {
  expect(run(ruleToCode({ do: "goTo", page: "stats" })).calls).toEqual([["goTo", "stats"]]);
  expect(run(ruleToCode({ do: "setGoal", amount: "9000" })).calls).toEqual([["setSetting", "monthlyGoal", 9000]]);
  expect(run(ruleToCode({ do: "setGoal", amount: "abc" })).calls).toEqual([]);
  const store = {};
  run(ruleToCode({ do: "count" }), {}, store);
  expect(run(ruleToCode({ do: "count" }), {}, store).result).toBe("2");
});
