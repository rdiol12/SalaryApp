import {
  computeDailyTarget,
  countWorkDays,
  getWorkDays,
  targetReachedAt,
  formatHoursMinutes,
  DEFAULT_WORK_DAYS,
} from "../dailyTarget.js";

const base = {
  employmentType: "global",
  monthlySalary: "10000",
  salaryCycleEndOfMonth: true,
  minMonthlyHours: "",
  minWeeklyHours: "",
};
const work = (h) => ({ type: "עבודה", totalHours: String(h) });

describe("work days", () => {
  test("default is Sunday to Thursday", () => {
    expect(getWorkDays({})).toEqual(DEFAULT_WORK_DAYS);
    expect(getWorkDays({ workDays: [3, 1, 1, 9] })).toEqual([1, 3]);
  });
  test("counts days in a range", () => {
    // December 2026: 1st is a Tuesday. Sun-Thu days from 1 to 31 = 23.
    expect(
      countWorkDays([0, 1, 2, 3, 4], new Date(2026, 11, 1), new Date(2026, 11, 31)),
    ).toBe(23);
    // Friday 4.12 only counts when forced.
    const fri = new Date(2026, 11, 4);
    expect(countWorkDays([0, 1, 2, 3, 4], fri, fri)).toBe(0);
    expect(countWorkDays([0, 1, 2, 3, 4], fri, fri, true)).toBe(1);
  });
});

describe("computeDailyTarget", () => {
  test("null for hourly jobs or no minimums", () => {
    expect(computeDailyTarget({ ...base, employmentType: "hourly", minMonthlyHours: "160" }, {})).toBeNull();
    expect(computeDailyTarget(base, {})).toBeNull();
  });

  test("spreads the missing monthly hours over the work days left", () => {
    const config = { ...base, minMonthlyHours: "160" };
    // 100 hours before Sunday 20.12; work days 20-31 Sun-Thu: 20,21,22,23,24,27,28,29,30,31 = 10
    const shifts = { "2026-12-01": work(60), "2026-12-10": work(40), "2026-11-30": work(9) };
    const t = computeDailyTarget(config, shifts, "2026-12-20");
    expect(t.basis).toBe("monthly");
    expect(t.monthly.workedBefore).toBe(100);
    expect(t.monthly.daysLeft).toBe(10);
    expect(t.hours).toBeCloseTo(6);
  });

  test("past vacation and sick days count as worked hours", () => {
    const config = { ...base, minMonthlyHours: "160" };
    const shifts = {
      "2026-12-01": work(60),
      "2026-12-10": { type: "חופש", totalHours: "8.00" },
      "2026-12-15": { type: "מחלה", totalHours: "8.00" },
    };
    const t = computeDailyTarget(config, shifts, "2026-12-20");
    expect(t.monthly.workedBefore).toBe(76);
    expect(t.monthly.daysLeft).toBe(10);
  });

  test("planned vacation counts ahead and is not a day left to work", () => {
    const config = { ...base, minMonthlyHours: "160" };
    const shifts = {
      "2026-12-01": work(100),
      "2026-12-24": { type: "חופש", totalHours: "8.00" }, // Thursday
      "2026-12-25": { type: "חופש", totalHours: "8.00" }, // Friday, not a work day
    };
    const t = computeDailyTarget(config, shifts, "2026-12-20");
    expect(t.monthly.workedBefore).toBe(116);
    expect(t.monthly.daysLeft).toBe(9);
    expect(t.hours).toBeCloseTo(44 / 9);
  });

  test("today's own shift is not counted as already worked", () => {
    const config = { ...base, minMonthlyHours: "160" };
    const t = computeDailyTarget(config, { "2026-12-20": work(5) }, "2026-12-20");
    expect(t.monthly.workedBefore).toBe(0);
    expect(t.hours).toBeCloseTo(16);
  });

  test("custom salary cycle", () => {
    const config = { ...base, salaryCycleEndOfMonth: false, salaryStartDay: "25", minMonthlyHours: "100" };
    // 20.12 belongs to the 25.11 - 24.12 cycle; days left 20,21,22,23,24 = 5
    const shifts = { "2026-11-26": work(50), "2026-11-20": work(30) };
    const t = computeDailyTarget(config, shifts, "2026-12-20");
    expect(t.monthly.workedBefore).toBe(50);
    expect(t.monthly.daysLeft).toBe(5);
    expect(t.hours).toBeCloseTo(10);
  });

  test("working on a day off counts it as a work day", () => {
    const config = { ...base, minMonthlyHours: "100", workDays: [0, 1, 2, 3, 4] };
    // Friday 25.12: no work days left in the month except Sun-Thu 27-31 (5)
    expect(computeDailyTarget(config, {}, "2026-12-25").isWorkDay).toBe(false);
    expect(computeDailyTarget(config, {}, "2026-12-25").monthly.daysLeft).toBe(5);
    expect(computeDailyTarget(config, {}, "2026-12-25", { working: true }).monthly.daysLeft).toBe(6);
  });

  test("weekly minimum and the larger of the two", () => {
    const config = { ...base, minWeeklyHours: "42", minMonthlyHours: "100" };
    // Wednesday 16.12: week started Sunday 13.12 with 10 hours. Days left Wed, Thu = 2
    const shifts = { "2026-12-13": work(10), "2026-12-01": work(80) };
    const t = computeDailyTarget(config, shifts, "2026-12-16");
    expect(t.weekly.remaining).toBe(32);
    expect(t.weekly.perDay).toBeCloseTo(16);
    expect(t.basis).toBe("weekly");
    expect(t.hours).toBeCloseTo(16);
  });

  test("minimum already met", () => {
    const config = { ...base, minMonthlyHours: "50" };
    const t = computeDailyTarget(config, { "2026-12-01": work(60) }, "2026-12-20");
    expect(t.hours).toBe(0);
  });

  test("no work days left puts everything on today", () => {
    const config = { ...base, minMonthlyHours: "10", workDays: [] };
    const t = computeDailyTarget(config, {}, "2026-12-31");
    expect(t.monthly.daysLeft).toBe(0);
    expect(t.hours).toBe(10);
  });
});

describe("helpers", () => {
  test("target reached time and formatting", () => {
    const start = new Date(2026, 11, 20, 8, 30);
    const at = targetReachedAt(start, 8.4);
    expect(at.getHours()).toBe(16);
    expect(at.getMinutes()).toBe(54);
    expect(formatHoursMinutes(8.4)).toBe("8:24");
    expect(formatHoursMinutes(6)).toBe("6:00");
  });
});
