import {
  getShiftColorPresets,
  getShiftColorLabel,
  upsertShiftColorPreset,
  removeShiftColorPreset,
  getShiftCustomColor,
  colorShifts,
  sameHours,
} from "../shiftColors.js";

describe("shift color presets", () => {
  it("saves a color with its meaning and renames it", () => {
    let config = {};
    config = { shiftColors: upsertShiftColorPreset(config, "#e5484d", "לילה") };
    expect(getShiftColorLabel(config, "#E5484D")).toBe("לילה");
    config = { shiftColors: upsertShiftColorPreset(config, "#E5484D", "כפולה") };
    expect(config.shiftColors).toEqual([{ color: "#E5484D", label: "כפולה" }]);
  });

  it("removes a color and ignores bad entries", () => {
    const config = {
      shiftColors: [
        { color: "#E5484D", label: "a" },
        { color: "#e5484d", label: "dup" },
        { label: "no color" },
        { color: "#30A46C", label: "b" },
      ],
    };
    expect(getShiftColorPresets(config)).toHaveLength(2);
    expect(removeShiftColorPreset(config, "#e5484d")).toEqual([
      { color: "#30A46C", label: "b" },
    ]);
  });

  it("reads a shift's own color", () => {
    expect(getShiftCustomColor({ color: "#30a46c" })).toBe("#30A46C");
    expect(getShiftCustomColor({})).toBeNull();
    expect(getShiftCustomColor(null)).toBeNull();
  });
});

describe("colorShifts", () => {
  const byJob = {
    main: {
      "2026-12-01": { type: "עבודה", startTime: "23:00", endTime: "07:00" },
      "2026-12-02": { type: "עבודה", startTime: "08:00", endTime: "16:00" },
    },
    j2: {
      "2026-12-03": { type: "עבודה", startTime: "23:00", endTime: "07:00", color: "#E5484D" },
      "2026-12-04": { type: "חופש" },
    },
  };

  it("colors every shift in every job", () => {
    const { byJob: out, count } = colorShifts(byJob, "#0090ff", () => true);
    expect(count).toBe(4);
    expect(out.main["2026-12-02"].color).toBe("#0090FF");
    expect(out.j2["2026-12-04"].color).toBe("#0090FF");
    expect(byJob.main["2026-12-02"].color).toBeUndefined(); // not mutated
  });

  it("colors only shifts with the same hours", () => {
    const ref = { type: "עבודה", startTime: "23:00", endTime: "07:00" };
    const { byJob: out, count } = colorShifts(byJob, "#E5484D", sameHours(ref));
    expect(count).toBe(1);
    expect(Object.keys(out)).toEqual(["main"]);
    expect(out.main["2026-12-01"].color).toBe("#E5484D");
    expect(out.main["2026-12-02"].color).toBeUndefined();
  });
});
