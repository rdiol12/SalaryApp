import { calculateNetSalary, predictEOM } from "../calculations.js";

const EOM = { salaryCycleEndOfMonth: true };
const day = (d) => `2026-01-${String(d).padStart(2, "0")}`;
const work = (d, earned = 400) => ({ date: day(d), type: "עבודה", totalHours: 8, earned });

// Jan 2026 (31 days), today = Jan 10.
const now = new Date(2026, 0, 10, 12);
const jan = new Date(2026, 0, 1);

const forecast = (shifts, config) => {
  const cfg = { ...EOM, hourlyRate: 50, ...config };
  const stats = calculateNetSalary(shifts, cfg, "2026-01");
  return { stats, predicted: predictEOM(stats, jan, shifts, cfg, now) };
};

describe("predictEOM with the month's shifts", () => {
  const tenDays = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((d) => work(d));

  test("matches the net of a month worked at the same pace", () => {
    const { predicted } = forecast(tenDays);
    const fullMonth = Array.from({ length: 31 }, (_, i) => work(i + 1));
    const actual = calculateNetSalary(fullMonth, { ...EOM, hourlyRate: 50 }, "2026-01").net;
    expect(predicted).toBe(actual);
  });

  test("a one-time bonus is not multiplied", () => {
    const bonus = { bonuses: [{ id: "b", name: "x", amount: 3000, month: "2026-01" }] };
    const base = forecast(tenDays).predicted;
    const withBonus = forecast(tenDays, bonus);
    // The bonus adds at most its own amount, not 3000 × 31/10.
    expect(withBonus.predicted - base).toBeLessThanOrEqual(3000);
  });

  test("a fixed travel allowance is not multiplied", () => {
    const base = forecast(tenDays).predicted;
    const withTravel = forecast(tenDays, { travelMonthlyFixed: 300 }).predicted;
    expect(withTravel - base).toBeLessThanOrEqual(300);
  });

  test("shifts already entered for later days are not extrapolated again", () => {
    // 21 future days all entered: nothing left to forecast.
    const all = [...tenDays, ...Array.from({ length: 21 }, (_, i) => work(i + 11))];
    const { stats, predicted } = forecast(all);
    expect(predicted).toBe(stats.net);
  });

  test("a few future shifts are counted once", () => {
    const some = [...tenDays, work(20), work(21)];
    const { predicted } = forecast(some);
    const fullMonth = Array.from({ length: 31 }, (_, i) => work(i + 1));
    const actual = calculateNetSalary(fullMonth, { ...EOM, hourlyRate: 50 }, "2026-01").net;
    expect(predicted).toBe(actual);
  });

  test("sick days are not extrapolated", () => {
    const sick = [1, 2, 3, 4, 5].map((d) => ({ date: day(d), type: "מחלה", totalHours: 8 }));
    const mixed = [...sick, ...[6, 7, 8, 9, 10].map((d) => work(d))];
    const { stats, predicted } = forecast(mixed);
    expect(predicted).toBeGreaterThan(stats.net);
    const onlyWork = forecast([6, 7, 8, 9, 10].map((d) => work(d))).predicted;
    // Sick pay so far is added once; the pace comes from work shifts only.
    expect(predicted - onlyWork).toBeLessThan(2000);
  });
});
