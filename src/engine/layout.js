/**
 * The UI engine's layout document: which pages the app has, the order of
 * the bottom tabs, and the tree of blocks each page draws.
 *
 * Phase 1: the app draws every page from DEFAULT_LAYOUT, which matches the
 * app as it was before the engine. Nobody edits the layout yet; later
 * phases add an editor that saves a user's own layout under LAYOUT_KEY.
 *
 * Shape:
 * {
 *   schemaVersion: 1,
 *   tabs: ["yearly", "stats", "list", "calendar"],   // tab bar order (RTL)
 *   pages: {
 *     <pageId>: {
 *       title,        // header title
 *       tabLabel,     // label under the tab icon
 *       icon, activeIcon,
 *       fab,          // optional { action, args }: floating "+" button
 *       allJobsChip,  // job switcher offers "all jobs" on this page
 *       root,         // block tree: { id, type, props?, children?, onPress? }
 *     }
 *   }
 * }
 */

export const LAYOUT_KEY = "ui_layout";
export const LAYOUT_SCHEMA_VERSION = 1;

export const DEFAULT_LAYOUT = Object.freeze({
  schemaVersion: LAYOUT_SCHEMA_VERSION,
  tabs: ["yearly", "stats", "list", "calendar"],
  pages: {
    calendar: {
      title: "שעות עבודה",
      tabLabel: "לוח",
      icon: "calendar-outline",
      activeIcon: "calendar",
      root: { id: "calendar-root", type: "calendar" },
    },
    list: {
      title: "שעות",
      tabLabel: "רשימה",
      icon: "list-outline",
      activeIcon: "list",
      fab: { action: "openAddShift" },
      root: {
        id: "list-root",
        type: "stack",
        props: { flex: 1 },
        children: [
          { id: "list-month-nav", type: "monthNavigator" },
          { id: "list-shifts", type: "shiftList" },
        ],
      },
    },
    stats: {
      title: "השכר שלי",
      tabLabel: "חודשי",
      icon: "bar-chart-outline",
      activeIcon: "bar-chart",
      allJobsChip: true,
      root: {
        id: "stats-root",
        type: "stack",
        props: { flex: 1 },
        children: [
          { id: "stats-month-nav", type: "monthNavigator" },
          { id: "stats-monthly", type: "monthlyStats" },
        ],
      },
    },
    yearly: {
      title: "גרף שנתי",
      tabLabel: "שנתי",
      icon: "trophy-outline",
      activeIcon: "trophy",
      root: { id: "yearly-root", type: "yearlyStats" },
    },
  },
});

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** Upgrades a stored layout to the current schema version. */
export function migrateLayout(raw) {
  if (!isObject(raw)) return null;
  const layout = { ...raw };
  if (typeof layout.schemaVersion !== "number") layout.schemaVersion = 1;
  // Future versions add their upgrade steps here, oldest first.
  return layout;
}

/**
 * Checks a block tree against the registry. Blocks of unknown types, and
 * blocks that are not objects, are dropped (with their children) and
 * reported in `problems`; the rest of the tree is kept.
 */
export function cleanBlock(block, isKnownType, problems = [], path = "root") {
  if (!isObject(block) || typeof block.type !== "string") {
    problems.push(`${path}: not a block`);
    return null;
  }
  if (!isKnownType(block.type)) {
    problems.push(`${path}: unknown block type "${block.type}"`);
    return null;
  }
  const out = { ...block };
  if (!isObject(out.props)) delete out.props;
  if (Array.isArray(block.children)) {
    out.children = block.children
      .map((child, i) => cleanBlock(child, isKnownType, problems, `${path}.${child?.id || i}`))
      .filter(Boolean);
  } else {
    delete out.children;
  }
  return out;
}

/**
 * Returns a layout that is safe to draw: unknown block types removed,
 * pages without a usable root dropped, and tabs that point at missing
 * pages removed. Falls back to the default layout when nothing usable is
 * left. `problems` lists what was dropped.
 */
export function validateLayout(raw, isKnownType) {
  const problems = [];
  const layout = migrateLayout(raw);
  if (!layout || !isObject(layout.pages)) {
    return { layout: DEFAULT_LAYOUT, problems: ["layout: missing or not an object"], usedDefault: true };
  }
  if (layout.schemaVersion > LAYOUT_SCHEMA_VERSION) {
    return {
      layout: DEFAULT_LAYOUT,
      problems: [`layout: schema ${layout.schemaVersion} is newer than this app (${LAYOUT_SCHEMA_VERSION})`],
      usedDefault: true,
    };
  }
  const pages = {};
  for (const [id, page] of Object.entries(layout.pages)) {
    if (!isObject(page)) {
      problems.push(`pages.${id}: not an object`);
      continue;
    }
    const root = cleanBlock(page.root, isKnownType, problems, `pages.${id}`);
    if (!root) continue;
    pages[id] = { ...page, root };
  }
  const tabs = (Array.isArray(layout.tabs) ? layout.tabs : []).filter((id) => {
    if (pages[id]) return true;
    problems.push(`tabs: no page "${id}"`);
    return false;
  });
  if (!tabs.length) {
    return { layout: DEFAULT_LAYOUT, problems: [...problems, "layout: no usable tabs"], usedDefault: true };
  }
  return { layout: { ...layout, pages, tabs }, problems, usedDefault: false };
}

/**
 * The pages shown as tabs, in tab order, without the ones the user turned
 * off in settings (config.enabledModules[pageId] === false).
 */
export function visibleTabPages(layout, enabledModules = {}) {
  return layout.tabs
    .filter((id) => (enabledModules || {})[id] !== false)
    .map((id) => ({ id, ...layout.pages[id] }));
}
