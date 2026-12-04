import {
  buildShiftShortcuts,
  resolveShiftShortcut,
  START_ACTION,
  END_ACTION,
  shortcutUrl,
  shortcutFromUrl,
} from "../shiftShortcuts.js";

const one = [{ id: "main", name: "אורט" }];
const two = [
  { id: "main", name: "אורט" },
  { id: "j2", name: "ממילא" },
];

describe("buildShiftShortcuts", () => {
  test("one job, no shift: a single start item", () => {
    const items = buildShiftShortcuts({ jobs: one, activeJobId: "main" });
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe("התחל משמרת");
    expect(items[0].params).toEqual({ action: START_ACTION, jobId: "main" });
  });

  test("two jobs, no shift: one start item per job, active job first", () => {
    const items = buildShiftShortcuts({ jobs: two, activeJobId: "j2" });
    expect(items.map((i) => i.title)).toEqual([
      "התחל משמרת · ממילא",
      "התחל משמרת · אורט",
    ]);
    expect(items[0].params.jobId).toBe("j2");
    expect(new Set(items.map((i) => i.id)).size).toBe(2);
  });

  test("at most 4 items", () => {
    const jobs = [1, 2, 3, 4, 5, 6].map((n) => ({ id: `j${n}`, name: `${n}` }));
    expect(buildShiftShortcuts({ jobs, activeJobId: "j1" })).toHaveLength(4);
  });

  test("shift running: only an end item for the clock's job", () => {
    const start = new Date(2026, 11, 4, 8, 5);
    const items = buildShiftShortcuts({
      jobs: two,
      activeJobId: "main",
      clockedIn: true,
      startTime: start,
      clockJobId: "j2",
    });
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe("סיים משמרת · ממילא");
    expect(items[0].subtitle).toBe("התחלת ב-08:05");
    expect(items[0].params).toEqual({ action: END_ACTION, jobId: "j2" });
  });

  test("one job, shift running: no job name in the title", () => {
    const items = buildShiftShortcuts({ jobs: one, clockedIn: true });
    expect(items[0].title).toBe("סיים משמרת");
  });

  test("never passes null in params (iOS userInfo)", () => {
    const items = buildShiftShortcuts({ jobs: [], clockedIn: false });
    expect(items[0].params).toEqual({ action: START_ACTION });
  });
});

describe("resolveShiftShortcut", () => {
  const start = (jobId) => ({ id: `${START_ACTION}:${jobId}`, params: { action: START_ACTION, jobId } });
  const end = { id: END_ACTION, params: { action: END_ACTION } };

  test("start for a known job", () => {
    expect(resolveShiftShortcut(start("j2"), { jobs: two })).toEqual({ type: "start", jobId: "j2" });
  });

  test("start for a removed job falls back to the active job", () => {
    expect(resolveShiftShortcut(start("gone"), { jobs: two })).toEqual({ type: "start", jobId: null });
  });

  test("stale actions are ignored", () => {
    expect(resolveShiftShortcut(start("main"), { jobs: two, clockedIn: true })).toBeNull();
    expect(resolveShiftShortcut(end, { jobs: two, clockedIn: false })).toBeNull();
  });

  test("end while a shift runs", () => {
    expect(resolveShiftShortcut(end, { jobs: two, clockedIn: true })).toEqual({ type: "end" });
  });

  test("works from the id when params are missing", () => {
    expect(resolveShiftShortcut({ id: END_ACTION }, { clockedIn: true })).toEqual({ type: "end" });
    expect(resolveShiftShortcut({ id: "other" }, {})).toBeNull();
    expect(resolveShiftShortcut(null, {})).toBeNull();
  });
});

describe("widget links", () => {
  test("round trip through a link", () => {
    const [item] = buildShiftShortcuts({ jobs: two, activeJobId: "j2" });
    const url = shortcutUrl("salarypro", item);
    expect(url).toBe("salarypro://shift?action=shift-start&jobId=j2");
    const action = shortcutFromUrl(url);
    expect(action.params).toEqual(item.params);
    expect(resolveShiftShortcut(action, { jobs: two, clockedIn: false })).toEqual({
      type: "start",
      jobId: "j2",
    });
  });

  test("end link without a job", () => {
    const action = shortcutFromUrl("salarypro://shift?action=shift-end");
    expect(resolveShiftShortcut(action, { jobs: two, clockedIn: true })).toEqual({ type: "end" });
  });

  test("other links are ignored", () => {
    expect(shortcutFromUrl("salarypro://other?action=shift-start")).toBeNull();
    expect(shortcutFromUrl("salarypro://shift?action=delete")).toBeNull();
    expect(shortcutFromUrl(null)).toBeNull();
  });
});
