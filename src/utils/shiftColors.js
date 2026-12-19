/**
 * Custom shift colors.
 *
 * A shift can carry its own color (`shift.color`, a hex from the palette).
 * What each color means is the user's choice and is saved once, for the
 * whole app, in the person config:
 *
 *   config.shiftColors = [{ color: "#E5484D", label: "לילה" }, ...]
 *
 * Shifts without a color keep the colors of their type (work, Shabbat,
 * vacation, sick).
 */

export const SHIFT_COLOR_PALETTE = [
  "#E5484D", // red
  "#F76B15", // orange
  "#FFC53D", // yellow
  "#30A46C", // green
  "#12A594", // teal
  "#0090FF", // blue
  "#3E63DD", // indigo
  "#8E4EC6", // purple
  "#D6409F", // pink
  "#6F6E77", // gray
];

const norm = (c) => (typeof c === "string" ? c.trim().toUpperCase() : "");

/** The saved color presets, cleaned up (valid entries, one per color). */
export const getShiftColorPresets = (config) => {
  const list = Array.isArray(config?.shiftColors) ? config.shiftColors : [];
  const seen = new Set();
  const out = [];
  list.forEach((p) => {
    const color = norm(p?.color);
    if (!color || seen.has(color)) return;
    seen.add(color);
    out.push({ color, label: String(p.label || "").trim() });
  });
  return out;
};

/** The meaning the user gave a color, or "". */
export const getShiftColorLabel = (config, color) => {
  const c = norm(color);
  const p = getShiftColorPresets(config).find((x) => x.color === c);
  return p ? p.label : "";
};

/**
 * Saves a color and its meaning in the presets. An empty label keeps the
 * color in the list (it was used) without a meaning.
 * Returns the new presets list.
 */
export const upsertShiftColorPreset = (config, color, label) => {
  const c = norm(color);
  const presets = getShiftColorPresets(config);
  if (!c) return presets;
  const text = String(label || "").trim();
  const i = presets.findIndex((p) => p.color === c);
  if (i === -1) return [...presets, { color: c, label: text }];
  const next = [...presets];
  next[i] = { color: c, label: text };
  return next;
};

/** Removes a color from the presets. */
export const removeShiftColorPreset = (config, color) =>
  getShiftColorPresets(config).filter((p) => p.color !== norm(color));

/** A shift's own color, or null. */
export const getShiftCustomColor = (shift) => {
  const c = norm(shift?.color);
  return c || null;
};

/**
 * Sets `color` on every shift that `match(date, shift)` accepts, in every
 * job. Returns { byJob, count }: the jobs that changed and how many shifts.
 */
export const colorShifts = (shiftsByJob, color, match) => {
  const c = norm(color) || undefined;
  const byJob = {};
  let count = 0;
  Object.entries(shiftsByJob || {}).forEach(([jobId, shifts]) => {
    let changed = false;
    const next = { ...(shifts || {}) };
    Object.entries(next).forEach(([date, s]) => {
      if (!s || !match(date, s)) return;
      if (norm(s.color) === (c || "")) return;
      const updated = { ...s };
      if (c) updated.color = c;
      else delete updated.color;
      next[date] = updated;
      changed = true;
      count += 1;
    });
    if (changed) byJob[jobId] = next;
  });
  return { byJob, count };
};

/** Same work hours (start and end) as `ref`, for timed shifts. */
export const sameHours = (ref) => (_date, s) =>
  !!ref?.startTime &&
  s.type === ref.type &&
  s.startTime === ref.startTime &&
  s.endTime === ref.endTime;
