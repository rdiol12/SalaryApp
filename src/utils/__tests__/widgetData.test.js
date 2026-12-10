import { buildWidgetSnapshot, countsBeforeClock } from "../widgetData.js";
import { migrateConfig, getJobConfig, calculateAllJobsSummary } from "../jobs.js";

const hourly = {
  employmentType: "hourly",
  hourlyRate: "50",
  travelDaily: "0",
  salaryCycleEndOfMonth: true,
  isBreakDeducted: false,
  pensionRate: "0.06",
};
const global = {
  employmentType: "global",
  monthlySalary: "10000",
  salaryCycleEndOfMonth: true,
  minMonthlyHours: "",
  minWeeklyHours: "40",
  workDays: [0, 1, 2, 3, 4],
};

const twoJobs = migrateConfig({
  userName: "רון",
  creditPoints: "2.25",
  jobs: [
    { id: "main", name: "אורט", isPrimary: true, settings: global },
    { id: "b", name: "ממילא", settings: hourly },
  ],
  activeJobId: "main",
});

const work = (h, startTime = "08:00") => ({ type: "עבודה", totalHours: String(h), startTime });

// Thursday 3 December 2026, 10:00.
const NOW = new Date(2026, 11, 3, 10, 0);

describe("buildWidgetSnapshot", () => {
  test("today's hours of one job on top, month pay of every job", () => {
    const shifts = {
      main: { "2026-12-01": work(8), "2026-12-03": work(3) },
      b: { "2026-12-02": work(5), "2026-12-03": work(2), "2026-11-30": work(4) },
    };
    const snap = buildWidgetSnapshot(twoJobs, shifts, null, NOW);

    expect(snap.date).toBe("2026-12-03");
    // ron: two jobs on one day showed 11:33 on top for 5:30 at the active
    // job. The top is the active job's; each job's today is in its row.
    expect(snap.todayHours).toBe(3);
    expect(snap.todayJob).toBe("אורט");
    expect(snap.jobs.map((j) => j.today)).toEqual([3, 2]);
    expect(snap.monthHours).toBe(18); // November shift left out
    expect(snap.monthLabel).toBe("דצמבר");
    expect(snap.clockStart).toBeNull();

    const summary = calculateAllJobsSummary(twoJobs, shifts, NOW);
    expect(snap.monthNet).toBe(Math.round(summary.total.net));
    expect(snap.monthGross).toBe(Math.round(summary.total.gross));
    expect(snap.jobs.map((j) => j.name)).toEqual(["אורט", "ממילא"]);
    expect(snap.jobs[0].global).toBe(true);
    expect(snap.jobs[1].hours).toBe(7);
  });

  test("on a running shift the top is that shift's job", () => {
    const shifts = {
      main: { "2026-12-03": { ...work(5.5, "06:00"), endTime: "11:30" } },
      b: { "2026-12-03": { ...work(2, "07:00"), endTime: "09:00" } },
    };
    const start = new Date(2026, 11, 3, 12, 0);
    const snap = buildWidgetSnapshot(twoJobs, shifts, start, new Date(2026, 11, 3, 13, 0), "b");
    expect(snap.todayHours).toBe(2);
    expect(snap.todayJob).toBe("ממילא");
    expect(snap.jobs.map((j) => j.today)).toEqual([5.5, 2]);
    // ממילא has no minimum, so no target from אורט's week either.
    expect(snap.target).toBeNull();
  });

  test("one job: no job name on top", () => {
    const one = migrateConfig({ ...hourly, userName: "x" });
    const id = one.activeJobId;
    const snap = buildWidgetSnapshot(one, { [id]: { "2026-12-03": work(4) } }, null, NOW);
    expect(snap.todayHours).toBe(4);
    expect(snap.todayJob).toBe("");
  });

  test("sick and vacation days are not hours worked", () => {
    const shifts = { main: { "2026-12-03": { type: "מחלה", totalHours: "8" } } };
    const snap = buildWidgetSnapshot(twoJobs, shifts, null, NOW);
    expect(snap.todayHours).toBe(0);
    expect(snap.monthHours).toBe(0);
  });

  test("one job: no per-job list", () => {
    const one = migrateConfig({ ...hourly, userName: "x" });
    const snap = buildWidgetSnapshot(one, { main: { "2026-12-03": work(4) } }, null, NOW);
    expect(snap.jobs).toEqual([]);
    expect(snap.todayHours).toBe(4);
    expect(snap.target).toBeNull(); // hourly job has no hours target
  });

  test("uses the salary month the day belongs to", () => {
    const cycle = migrateConfig({
      ...hourly,
      userName: "x",
      salaryCycleEndOfMonth: false,
      salaryStartDay: "25",
      salaryEndDay: "24",
    });
    // 26 November belongs to the December salary month.
    const snap = buildWidgetSnapshot(
      cycle,
      { main: { "2026-11-25": work(5), "2026-11-24": work(9) } },
      null,
      new Date(2026, 10, 26, 9, 0),
    );
    expect(snap.monthLabel).toBe("דצמבר");
    expect(snap.monthHours).toBe(5);
  });

  test("weekly target, and when it is reached on a running shift", () => {
    // Sun–Wed 29.11–2.12: 32 hours, 8 left for Thursday.
    const shifts = {
      main: {
        "2026-11-29": work(8),
        "2026-11-30": work(8),
        "2026-12-01": work(8),
        "2026-12-02": work(8),
      },
    };
    const idle = buildWidgetSnapshot(twoJobs, shifts, null, NOW);
    expect(idle.target).toEqual({
      hours: 8,
      reachAt: null,
      met: false,
      basis: "weekly",
      minimum: 40,
      worked: 32,
    });
    expect(idle.weekHours).toBe(32);

    const start = new Date(2026, 11, 3, 8, 0);
    const running = buildWidgetSnapshot(twoJobs, shifts, start, NOW);
    expect(running.clockStart).toBe(start.toISOString());
    expect(new Date(running.target.reachAt).getTime()).toBe(
      new Date(2026, 11, 3, 16, 0).getTime(),
    );
  });

  test("target met", () => {
    const shifts = {
      main: Object.fromEntries(
        ["2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02"].map((d) => [d, work(10)]),
      ),
    };
    const snap = buildWidgetSnapshot(twoJobs, shifts, null, NOW);
    expect(snap.target).toMatchObject({ hours: 0, reachAt: null, met: true, worked: 40 });
  });

  test("alert time only while on shift and when turned on", () => {
    const start = new Date(2026, 11, 3, 8, 30);
    expect(buildWidgetSnapshot(twoJobs, {}, start, NOW).alert).toBeNull();

    const on = { ...twoJobs, workAlert: { enabled: true, thresholdHours: 8 } };
    expect(buildWidgetSnapshot(on, {}, null, NOW).alert).toBeNull();
    const snap = buildWidgetSnapshot(on, {}, start, NOW);
    expect(snap.alert.hours).toBe(8);
    expect(new Date(snap.alert.at).getTime()).toBe(new Date(2026, 11, 3, 16, 30).getTime());
  });

  test("month label follows the active job", () => {
    const active = { ...twoJobs, activeJobId: "b" };
    expect(getJobConfig(active).jobName).toBe("ממילא");
    expect(buildWidgetSnapshot(active, {}, null, NOW).monthLabel).toBe("דצמבר");
  });

  test("start buttons per job when idle, one end button on a shift", () => {
    const idle = buildWidgetSnapshot(twoJobs, {}, null, NOW);
    expect(idle.actions).toEqual([
      { title: "התחל · אורט", url: "salarypro://shift?action=shift-start&jobId=main" },
      { title: "התחל · ממילא", url: "salarypro://shift?action=shift-start&jobId=b" },
    ]);

    const start = new Date(2026, 11, 3, 8, 0);
    const running = buildWidgetSnapshot(twoJobs, {}, start, NOW, "b");
    expect(running.actions).toHaveLength(1);
    expect(running.actions[0].title).toBe("סיים · ממילא");
    expect(running.actions[0].url).toBe("salarypro://shift?action=shift-end&jobId=b");

    const one = migrateConfig({ ...hourly, userName: "x" });
    expect(buildWidgetSnapshot(one, {}, null, NOW).actions[0].title).toBe("התחל משמרת");
  });

  test("forecast is at least the month so far; week hours from Sunday", () => {
    const shifts = {
      main: { "2026-11-29": work(8), "2026-12-01": work(8) },
      b: { "2026-11-28": work(5), "2026-12-02": work(5), "2026-12-03": work(3) },
    };
    const snap = buildWidgetSnapshot(twoJobs, shifts, null, NOW);
    expect(snap.weekHours).toBe(24); // Saturday 28.11 is last week
    expect(snap.forecastNet).toBeGreaterThan(snap.monthNet);
  });

  test("a shift saved for today does not add to a running clock", () => {
    // ron: clocked in at 8:14 with an 08:00-16:00 shift already saved for
    // today; the timer showed 9:04 at 9:18 instead of 1:04.
    const start = new Date(2026, 11, 3, 8, 14);
    const planned = { ...work(8), endTime: "16:00" };
    const snap = buildWidgetSnapshot(twoJobs, { main: { "2026-12-03": planned } }, start, NOW, "main");
    expect(snap.todayHours).toBe(0);
  });
});

describe("countsBeforeClock", () => {
  const start = new Date(2026, 11, 3, 14, 0).toISOString();
  const shift = (s, e) => ({ startTime: s, endTime: e });

  test("everything counts when no shift is running", () => {
    expect(countsBeforeClock(shift("08:00", "16:00"), "a", null, null)).toBe(true);
  });

  test("a shift that ended before the clock started counts", () => {
    expect(countsBeforeClock(shift("06:00", "12:00"), "b", start, "a")).toBe(true);
    expect(countsBeforeClock(shift("08:00", "14:00"), "b", start, "a")).toBe(true);
  });

  test("an overlapping, later or overnight shift does not", () => {
    expect(countsBeforeClock(shift("08:00", "16:00"), "b", start, "a")).toBe(false);
    expect(countsBeforeClock(shift("15:00", "18:00"), "b", start, "a")).toBe(false);
    expect(countsBeforeClock(shift("22:00", "06:00"), "b", start, "a")).toBe(false);
  });

  test("without times only another job's shift counts", () => {
    expect(countsBeforeClock({}, "b", start, "a")).toBe(true);
    expect(countsBeforeClock({}, "a", start, "a")).toBe(false);
  });
});
