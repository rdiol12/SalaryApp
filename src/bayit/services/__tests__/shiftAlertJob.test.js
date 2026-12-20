/**
 * Plan phase 5: the shift alerts run in the main app and follow the job
 * being clocked, not the job on screen.
 */
import { shiftAlertJobId } from "../shiftAlertJob.js";

describe("which job the shift alerts follow", () => {
  const jobIds = ["main", "j2"];
  test("the clocked job while clocked in", () => {
    expect(shiftAlertJobId({ clockedIn: true, clockJobId: "j2", activeJobId: "main", jobIds })).toBe("j2");
  });
  test("the job on screen when not clocked in", () => {
    expect(shiftAlertJobId({ clockedIn: false, clockJobId: "j2", activeJobId: "main", jobIds })).toBe("main");
  });
  test("the job on screen when the clocked job is gone or unknown", () => {
    expect(shiftAlertJobId({ clockedIn: true, clockJobId: "old", activeJobId: "main", jobIds })).toBe("main");
    expect(shiftAlertJobId({ clockedIn: true, clockJobId: null, activeJobId: "j2", jobIds })).toBe("j2");
  });
});
