import { buildShiftActivity } from "../widgetData.js";

describe("buildShiftActivity", () => {
  it("is null without a running shift", () => {
    expect(buildShiftActivity({ clockStart: null, todayHours: 3 })).toBeNull();
    expect(buildShiftActivity(null)).toBeNull();
  });

  it("counts only the running shift, not hours saved earlier today", () => {
    const a = buildShiftActivity(
      {
        clockStart: "2026-12-19T12:00:00.000Z",
        todayHours: 1.5,
        target: { met: false, reachAt: "2026-12-19T18:30:00.000Z" },
        alert: { hours: 9, at: "2026-12-19T19:30:00.000Z" },
      },
      "מסעדה",
    );
    expect(a).toEqual({
      jobName: "מסעדה",
      timerStart: "2026-12-19T12:00:00.000Z",
      clockStart: "2026-12-19T12:00:00.000Z",
      targetAt: "2026-12-19T18:30:00.000Z",
      alertHours: 9,
      alertAt: "2026-12-19T19:30:00.000Z",
    });
  });

  it("drops a target that is already met", () => {
    const a = buildShiftActivity({
      clockStart: "2026-12-19T12:00:00.000Z",
      todayHours: 0,
      target: { met: true, reachAt: null },
      alert: null,
    });
    expect(a.targetAt).toBeNull();
    expect(a.alertAt).toBeNull();
    expect(a.jobName).toBe("");
  });
});
