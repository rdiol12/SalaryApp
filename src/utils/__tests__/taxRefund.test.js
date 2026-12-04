import { estimateAnnualTaxRefund, bracketTax } from "../taxRefund.js";
import { isRestDay } from "../holidays.js";
import { migrateConfig, createJob, MAIN_JOB_ID } from "../jobs.js";

const base = {
  userName: "רון",
  creditPoints: "2.25",
  employmentType: "global",
  monthlySalary: "10000",
  salaryCycleEndOfMonth: true,
  salaryStartDay: "1",
  salaryEndDay: "31",
  travelDaily: "0",
  pensionRate: "0.06",
  isBreakDeducted: false,
};

const shift = (date, hours = 8) => ({
  date,
  type: "עבודה",
  totalHours: String(hours),
  hourlyPercent: "100",
  bonus: "0",
});

// One shift a month in the main job; a few hourly shifts in the second job.
const setup = (months = 12) => {
  const full = migrateConfig(base);
  const second = createJob({
    name: "ממילא",
    settings: {
      hourlyRate: "50",
      travelDaily: "0",
      salaryCycleEndOfMonth: true,
      salaryStartDay: "1",
      salaryEndDay: "31",
      isBreakDeducted: false,
      pensionRate: "0.06",
    },
  });
  full.jobs.push(second);
  const main = {};
  const extra = {};
  for (let m = 1; m <= months; m++) {
    const mm = String(m).padStart(2, "0");
    const day = isRestDay(`2025-${mm}-05`) ? "06" : "05";
    main[`2025-${mm}-${day}`] = shift(`2025-${mm}-${day}`);
    // 48 hours * 50 = 2,400 a month
    // Six regular days (work on Saturday or a holiday is paid 150%).
    let added = 0;
    for (let d = 10; added < 6; d++) {
      if (isRestDay(`2025-${mm}-${d}`)) continue;
      extra[`2025-${mm}-${d}`] = shift(`2025-${mm}-${d}`, 8);
      added++;
    }
  }
  return { full, shiftsByJob: { [MAIN_JOB_ID]: main, [second.id]: extra } };
};

const now = new Date(2026, 5, 1);

describe("bracketTax", () => {
  test("uses the monthly brackets scaled to the months", () => {
    expect(bracketTax(10000, 1)).toBeCloseTo(7010 * 0.1 + 2990 * 0.14);
    expect(bracketTax(120000, 12)).toBeCloseTo(12 * bracketTax(10000, 1));
  });
});

describe("estimateAnnualTaxRefund", () => {
  test("a second job taxed at 47% gives a refund on the combined income", () => {
    const { full, shiftsByJob } = setup();
    const r = estimateAnnualTaxRefund(full, shiftsByJob, 2025, now);
    expect(r.hasData).toBe(true);
    expect(r.months).toBe(12);
    expect(r.gross).toBe(12 * 12400);
    // Second job: 47% of 2,400 less the 35% pension credit on 144.
    expect(r.jobs[1].withheld).toBeCloseTo(12 * (1128 - 144 * 0.35), -1);
    // Liability: brackets on 12,400/month minus credit points and pension credit.
    const expected = 12 * (bracketTax(12400, 1) - 2.25 * 242 - 679 * 0.35);
    expect(r.liability).toBeCloseTo(expected, -1);
    expect(r.refund).toBe(r.withheld - r.liability);
    expect(r.refund).toBeGreaterThan(7000);
  });

  test("a year that started mid-way is counted from the first month with data", () => {
    const { full, shiftsByJob } = setup(12);
    Object.keys(shiftsByJob).forEach((id) => {
      Object.keys(shiftsByJob[id]).forEach((d) => {
        if (d < "2025-07") delete shiftsByJob[id][d];
      });
    });
    const r = estimateAnnualTaxRefund(full, shiftsByJob, 2025, now);
    expect(r.firstMonth).toBe(6);
    expect(r.months).toBe(6);
    expect(r.isPartialYear).toBe(true);
    expect(r.creditPointsValue).toBe(Math.round(2.25 * 242 * 6));
  });

  test("the current year is counted up to this month", () => {
    const { full, shiftsByJob } = setup();
    const r = estimateAnnualTaxRefund(full, shiftsByJob, 2025, new Date(2025, 2, 20));
    expect(r.lastMonth).toBe(2);
    expect(r.months).toBe(3);
  });

  test("no shifts means no estimate", () => {
    const full = migrateConfig(base);
    expect(estimateAnnualTaxRefund(full, {}, 2025, now).hasData).toBe(false);
    expect(estimateAnnualTaxRefund(full, {}, 2030, now).hasData).toBe(false);
  });
});
