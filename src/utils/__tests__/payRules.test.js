import { calculateShiftEarned } from "../jobs.js";
import { calculateNetSalary } from "../calculations.js";
import { getFilteredShiftsForMonth, sickDayNumber } from "../shiftFilters.js";
import { shiftPayPercent } from "../shiftUtils.js";
import { isRestDay, holidayName } from "../holidays.js";

const config = {
  employmentType: "hourly",
  hourlyRate: "50",
  travelDaily: "0",
  salaryStartDay: "1",
  salaryEndDay: "31",
  salaryCycleEndOfMonth: true,
  isBreakDeducted: false,
  pensionRate: "0.06",
  overtimeTiers: [{ from: 0, to: null, multiplier: 1 }],
};
const sick = { type: "מחלה", totalHours: "8" };

describe("sick pay", () => {
  test("day 1 unpaid, days 2-3 half, day 4 full, same per shift and per month", () => {
    const map = {
      "2026-11-02": sick,
      "2026-11-03": sick,
      "2026-11-04": sick,
      "2026-11-05": sick,
    };
    const earned = Object.keys(map).map((d) => calculateShiftEarned(d, map[d], config, map));
    expect(earned).toEqual([0, 200, 200, 400]);
    const monthly = getFilteredShiftsForMonth(map, config, 10, 2026, (d, s) =>
      calculateShiftEarned(d, s, config, map),
    );
    expect(calculateNetSalary(monthly, config).sicknessPay).toBe(800);
  });

  test("sick days that are not back to back each start a new streak", () => {
    const shifts = [
      { date: "2026-11-02", ...sick },
      { date: "2026-11-05", ...sick },
    ];
    expect(calculateNetSalary(shifts, config).sicknessPay).toBe(0);
  });

  test("a streak carries over from the previous month", () => {
    const map = { "2026-10-31": sick, "2026-11-01": sick };
    expect(sickDayNumber(map, "2026-11-01")).toBe(2);
    const monthly = getFilteredShiftsForMonth(map, config, 10, 2026, () => 0);
    expect(calculateNetSalary(monthly, config).sicknessPay).toBe(200);
  });
});

describe("rest day pay", () => {
  test("work on Saturday or a holiday is paid 150%", () => {
    expect(shiftPayPercent({ type: "עבודה" }, "2026-12-05")).toBe(1.5); // Saturday
    expect(shiftPayPercent({ type: "עבודה" }, "2026-09-21")).toBe(1.5); // Yom Kippur
    expect(shiftPayPercent({ type: "עבודה" }, "2026-12-04")).toBe(1); // Friday
    expect(shiftPayPercent({ type: "שבת" }, "2026-12-04")).toBe(1.5);
    expect(shiftPayPercent({ type: "עבודה", hourlyPercent: "200" }, "2026-12-05")).toBe(2);
    expect(calculateShiftEarned("2026-12-05", { type: "עבודה", totalHours: "8" }, config, {})).toBe(600);
  });

  test("holidays", () => {
    expect(holidayName("2026-04-02")).toBe("פסח");
    expect(holidayName("2026-04-22")).toBe("יום העצמאות");
    expect(isRestDay("2026-12-03")).toBe(false);
  });
});

describe("mergeShifts", () => {
  const { mergeShifts } = require("../shiftUtils.js");
  test("adds the hours of a second shift on the same day", () => {
    const m = mergeShifts(
      { type: "עבודה", startTime: "08:00", endTime: "12:00", totalHours: "4.00", bonus: "0", notes: "" },
      { type: "עבודה", startTime: "18:00", endTime: "21:30", totalHours: "3.50", bonus: "0", notes: "" },
    );
    expect(m.totalHours).toBe("7.50");
    expect(m.startTime).toBe("08:00");
    expect(m.endTime).toBe("21:30");
    expect(m.notes).toContain("18:00-21:30");
  });
});
