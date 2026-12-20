import { explainError } from "../explainError.js";

test("explains common errors", () => {
  expect(explainError("Cannot read properties of undefined (reading 'deeper')")).toEqual([
    expect.stringContaining("{0}"),
    "deeper",
  ]);
  expect(explainError("undefined is not an object (evaluating 'a.nope.deeper')")[1]).toBe("a.nope.deeper");
  expect(explainError("monthNet is not defined")[1]).toBe("monthNet");
  expect(explainError("Can't find variable: foo")[1]).toBe("foo");
  expect(explainError("api.sav is not a function")[1]).toBe("api.sav");
  expect(explainError("Unexpected end of input")).toHaveLength(1);
  expect(explainError("something else")).toBe(null);
});
