import {
  buildWorkAlerts,
  getWorkAlertSettings,
  dateKey,
} from "../workAlert.js";

const start = new Date(2026, 11, 4, 8, 0, 0);
const at = (h, m = 0) => new Date(2026, 11, 4, h, m, 0).getTime();
const before = new Date(2026, 11, 4, 8, 1, 0);

describe("getWorkAlertSettings", () => {
  test("defaults to off, 8 hours", () => {
    const s = getWorkAlertSettings({});
    expect(s.enabled).toBe(false);
    expect(s.thresholdHours).toBe(8);
  });
});

describe("buildWorkAlerts", () => {
  const on = (extra = {}) => getWorkAlertSettings({ workAlert: { enabled: true, ...extra } });

  test("nothing when disabled", () => {
    expect(buildWorkAlerts(start, getWorkAlertSettings({}), false, before)).toEqual([]);
  });

  test("alert at 8h plus reminders when not approved", () => {
    const a = buildWorkAlerts(start, on({ repeatMinutes: 15, repeatCount: 3 }), false, before);
    expect(a.map((n) => n.date.getTime())).toEqual([at(16), at(16, 15), at(16, 30), at(16, 45)]);
    expect(new Set(a.map((n) => n.id)).size).toBe(4);
  });

  test("lead time adds an early notice", () => {
    const a = buildWorkAlerts(start, on({ leadMinutes: 15, repeatMinutes: 0 }), false, before);
    expect(a.map((n) => n.date.getTime())).toEqual([at(15, 45), at(16)]);
  });

  test("approved day: no reminders to stop", () => {
    const a = buildWorkAlerts(start, on({ repeatMinutes: 15, repeatCount: 3 }), true, before);
    expect(a).toHaveLength(1);
    expect(a[0].body).toContain("אושרו");
  });

  test("custom threshold and past alerts skipped", () => {
    const a = buildWorkAlerts(start, on({ thresholdHours: 9, repeatMinutes: 30, repeatCount: 2 }), false, new Date(at(17, 10)));
    expect(a.map((n) => n.date.getTime())).toEqual([at(17, 30), at(18)]);
  });

  test("ids stay the same for the same slot", () => {
    const a = buildWorkAlerts(start, on({ repeatMinutes: 15, repeatCount: 3 }), false, new Date(at(16, 5)));
    expect(a.map((n) => n.id)).toEqual(["work-alert-1", "work-alert-2", "work-alert-3"]);
  });
});

test("dateKey uses local date", () => {
  expect(dateKey(start)).toBe("2026-12-04");
});

describe("findOngoingManualShift", () => {
  const { findOngoingManualShift } = require("../workAlert.js");
  const now = new Date(2026, 11, 4, 12, 0, 0);

  test("today's shift running now", () => {
    const r = findOngoingManualShift({ "2026-12-04": { type: "עבודה", startTime: "08:00", endTime: "17:30" } }, now);
    expect(r.start.getTime()).toBe(at(8));
    expect(r.end.getTime()).toBe(at(17, 30));
  });

  test("ended or not started yet: null", () => {
    expect(findOngoingManualShift({ "2026-12-04": { type: "עבודה", startTime: "06:00", endTime: "11:00" } }, now)).toBeNull();
    expect(findOngoingManualShift({ "2026-12-04": { type: "עבודה", startTime: "13:00", endTime: "20:00" } }, now)).toBeNull();
  });

  test("overnight shift from yesterday", () => {
    const early = new Date(2026, 11, 4, 2, 0, 0);
    const r = findOngoingManualShift({ "2026-12-03": { type: "עבודה", startTime: "20:00", endTime: "06:00" } }, early);
    expect(r.start.getDate()).toBe(3);
    expect(r.end.getTime()).toBe(at(6));
  });

  test("sick day ignored", () => {
    expect(findOngoingManualShift({ "2026-12-04": { type: "מחלה", startTime: "08:00", endTime: "17:00" } }, now)).toBeNull();
  });
});
