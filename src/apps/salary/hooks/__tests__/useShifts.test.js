// A tiny hook mockRunner stands in for React: state, refs and effects of one
// component, rendered again after every state change.
const mockRunner = { hooks: [], i: 0, effects: [], render: null };
jest.mock("react", () => {
  const slot = (init) => {
    const i = mockRunner.i++;
    if (!(i in mockRunner.hooks)) mockRunner.hooks[i] = init();
    return [i, mockRunner.hooks[i]];
  };
  return {
    useState: (init) => {
      const [i, cell] = slot(() => ({ v: typeof init === "function" ? init() : init }));
      const set = (u) => {
        cell.v = typeof u === "function" ? u(cell.v) : u;
        mockRunner.render();
      };
      return [cell.v, set];
    },
    useRef: (init) => slot(() => ({ current: init }))[1],
    useCallback: (fn) => fn,
    useEffect: (fn, deps) => {
      const [, cell] = slot(() => ({ deps: undefined }));
      const changed = !cell.deps || !deps || deps.some((d, k) => d !== cell.deps[k]);
      if (changed) {
        cell.deps = deps;
        mockRunner.effects.push(fn);
      }
    },
  };
});
jest.mock("react-native", () => ({ Alert: { alert: jest.fn() } }));
jest.mock("expo-haptics", () => ({ impactAsync() {}, notificationAsync() {}, ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock("../../utils/calculations.js", () => ({ setCoordinationShiftsSource() {} }));
jest.mock("../../utils/jobs.js", () => ({
  getJobs: (c) => c.jobs,
  shiftsStorageKey: (id) => (id === "main" ? "shifts" : `shifts_${id}`),
  calculateShiftEarned: () => 0,
  makeMonthShiftsSource: () => null,
}));
jest.mock("../../utils/shiftFilters.js", () => ({ getFilteredShiftsForMonth: () => [] }));
jest.mock("../../../../shared/i18n", () => ({ t: (s) => s }));

const mockStore = {};
let mockRelease = null; // holds reads back while set
jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: (k) =>
    new Promise((resolve) => {
      const go = () => resolve(k in mockStore ? mockStore[k] : null);
      if (mockRelease) mockRelease.push(go);
      else go();
    }),
  setItem: async (k, v) => {
    mockStore[k] = v;
  },
  removeItem: async (k) => {
    delete mockStore[k];
  },
}));

const useShifts = require("../useShifts.js").default;

const mount = (config) => {
  let out;
  mockRunner.hooks = [];
  mockRunner.render = () => {
    mockRunner.i = 0;
    mockRunner.effects = [];
    out = useShifts(config, config);
    mockRunner.effects.splice(0).forEach((fn) => fn());
  };
  mockRunner.render();
  return () => out;
};
const flush = () => new Promise((r) => setTimeout(r, 0));

const config = { jobId: "main", jobs: [{ id: "main" }, { id: "j2" }] };

beforeEach(() => {
  Object.keys(mockStore).forEach((k) => delete mockStore[k]);
  mockRelease = null;
});

test("a shift saved before the stored shifts are read is added to them, not saved over them", async () => {
  mockStore.shifts = JSON.stringify({ "2026-12-01": { type: "עבודה" } });
  mockStore.shifts_j2 = JSON.stringify({ "2026-12-02": { type: "עבודה" }, "2026-12-03": { type: "עבודה" } });
  mockRelease = [];
  const hook = mount(config);
  expect(hook().loaded).toBe(false);

  // A shift ended from the lock screen as the app opens, for the second job.
  hook().saveShiftForJob("j2", "2026-12-22", { type: "עבודה" });
  hook().handleSaveShift("2026-12-21", { type: "עבודה" });
  await flush();
  // Nothing was written over the stored lists.
  expect(Object.keys(JSON.parse(mockStore.shifts_j2))).toHaveLength(2);
  expect(Object.keys(JSON.parse(mockStore.shifts))).toHaveLength(1);

  mockRelease.splice(0).forEach((go) => go());
  mockRelease = null;
  await flush();
  await flush();

  expect(hook().loaded).toBe(true);
  expect(Object.keys(hook().shiftsByJob.j2).sort()).toEqual(["2026-12-02", "2026-12-03", "2026-12-22"]);
  expect(Object.keys(hook().shifts).sort()).toEqual(["2026-12-01", "2026-12-21"]);
  expect(Object.keys(JSON.parse(mockStore.shifts_j2)).sort()).toEqual(["2026-12-02", "2026-12-03", "2026-12-22"]);
  expect(Object.keys(JSON.parse(mockStore.shifts)).sort()).toEqual(["2026-12-01", "2026-12-21"]);
});

test("loads every job's shifts", async () => {
  mockStore.shifts = JSON.stringify({ "2026-12-01": { type: "עבודה" } });
  mockStore.shifts_j2 = JSON.stringify({ "2026-12-02": { type: "עבודה" } });
  const hook = mount(config);
  await flush();
  await flush();
  expect(hook().loaded).toBe(true);
  expect(Object.keys(hook().shiftsByJob)).toEqual(["main", "j2"]);
});

test("a restore wins over a read still on its way", async () => {
  mockStore.shifts_j2 = JSON.stringify({ old: {} });
  mockRelease = [];
  const hook = mount(config);
  hook().restoreAllShifts({ j2: { "2026-12-05": { type: "עבודה" } } });
  mockRelease.splice(0).forEach((go) => go());
  mockRelease = null;
  await flush();
  await flush();
  expect(Object.keys(hook().shiftsByJob.j2)).toEqual(["2026-12-05"]);
});
