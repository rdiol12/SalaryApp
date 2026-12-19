import {
  buildBackup,
  parseBackup,
  backupFileName,
  jobsMissingFromBackup,
  describeBackup,
  describeLastBackup,
  shouldRemindBackup,
  BackupError,
} from "../backup.js";
import { MAIN_JOB_ID } from "../jobs.js";

const DAY = 86400000;
const config = {
  userName: "רון",
  jobs: [
    { id: MAIN_JOB_ID, name: "משרד", settings: {} },
    { id: "job2", name: "מסעדה", settings: {} },
  ],
  activeJobId: MAIN_JOB_ID,
};
const shiftsByJob = {
  [MAIN_JOB_ID]: { "2026-12-01": { type: "work" }, "2026-12-02": { type: "work" } },
  job2: { "2026-12-03": { type: "work" } },
};

describe("backup", () => {
  test("round trip keeps every job's shifts", () => {
    const file = JSON.stringify(buildBackup(config, shiftsByJob, 1764849600000));
    const b = parseBackup(file);
    expect(b.config).toEqual(config);
    expect(b.jobShifts).toEqual(shiftsByJob);
    expect(b.shiftCount).toBe(3);
    expect(b.jobCount).toBe(2);
    expect(b.timestamp).toBe(1764849600000);
  });

  test("backup also keeps the first job's shifts under 'shifts' for older builds", () => {
    expect(buildBackup(config, shiftsByJob).shifts).toBe(shiftsByJob[MAIN_JOB_ID]);
  });

  test("version 1 files: shifts belong to the first job", () => {
    const b = parseBackup(
      JSON.stringify({ config: { userName: "x", hourlyRate: "40" }, shifts: { "2025-01-01": {} } }),
    );
    expect(b.jobShifts).toEqual({ [MAIN_JOB_ID]: { "2025-01-01": {} } });
    expect(b.timestamp).toBeNull();
  });

  test("every job in the config gets a shift map, others are dropped", () => {
    const b = parseBackup({
      config,
      jobShifts: { [MAIN_JOB_ID]: { a: {} }, ghost: { b: {} } },
    });
    expect(b.jobShifts).toEqual({ [MAIN_JOB_ID]: { a: {} }, job2: {} });
  });

  test("rejects files that are not backups", () => {
    expect(() => parseBackup("not json")).toThrow(BackupError);
    expect(() => parseBackup("[]")).toThrow(BackupError);
    expect(() => parseBackup(JSON.stringify({ shifts: {} }))).toThrow(BackupError);
    expect(() => parseBackup(JSON.stringify({ config: {} }))).toThrow(BackupError);
  });

  test("jobs on the phone that the backup lacks", () => {
    const phone = { jobs: [...config.jobs, { id: "job3", settings: {} }] };
    expect(jobsMissingFromBackup(phone, config)).toEqual(["job3"]);
    expect(jobsMissingFromBackup(phone, { userName: "old" })).toEqual(["job2", "job3"]);
  });

  test("file name has the date", () => {
    expect(backupFileName(new Date(2026, 11, 4, 9, 5))).toBe("salary_backup_2026-12-04_0905.json");
  });

  test("descriptions", () => {
    expect(describeBackup({ timestamp: new Date(2026, 11, 4).getTime(), jobCount: 2, shiftCount: 3 }))
      .toBe("גיבוי מתאריך 04/12/2026, 3 משמרות, 2 עבודות");
    expect(describeLastBackup(null)).toBe("עוד לא נעשה גיבוי");
    const now = new Date(2026, 11, 4, 12).getTime();
    expect(describeLastBackup(now - 3 * DAY, now)).toBe("גיבוי אחרון: לפני 3 ימים (01/12/2026)");
  });

  test("reminder", () => {
    const now = Date.now();
    expect(shouldRemindBackup({ shiftCount: 0, now })).toBe(false);
    expect(shouldRemindBackup({ shiftCount: 4, now })).toBe(false);
    expect(shouldRemindBackup({ shiftCount: 5, now })).toBe(true);
    expect(shouldRemindBackup({ shiftCount: 5, lastBackupAt: now - 10 * DAY, now })).toBe(false);
    expect(shouldRemindBackup({ shiftCount: 5, lastBackupAt: now - 31 * DAY, now })).toBe(true);
    expect(
      shouldRemindBackup({ shiftCount: 5, lastBackupAt: now - 31 * DAY, lastReminderAt: now - 2 * DAY, now }),
    ).toBe(false);
  });
});

describe("app databases in backups", () => {
  test("are written when there are some, and read back", () => {
    const file = JSON.stringify(buildBackup({ jobs: [] }, {}, 1, { m1: "U1FMaXRl", "../x": "bad" }));
    const back = parseBackup(file);
    expect(back.appDbs).toEqual({ m1: "U1FMaXRl" });
    expect(JSON.parse(JSON.stringify(buildBackup({ jobs: [] }, {}, 1, {}))).appDbs).toBeUndefined();
    expect(parseBackup(JSON.stringify(buildBackup({ jobs: [] }, {}, 1))).appDbs).toBeNull();
  });
});
