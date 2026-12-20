/**
 * Layout files: sharing screens between phones as plain JSON files
 * (AirDrop, WhatsApp, Files...). No server is involved.
 *
 * A file holds either the whole layout (every tab and page) or one page:
 *   { app: "SalaryApp", kind: "layout", fileVersion, schemaVersion, exportedAt, layout }
 *   { app: "SalaryApp", kind: "page",   fileVersion, schemaVersion, exportedAt, page }
 *
 * Everything here is pure; reading and writing files is in layoutFiles.js.
 */
import { LAYOUT_SCHEMA_VERSION, cleanBlock, validateLayout } from "./layout.js";
import { t } from "../../shared/i18n";

export const LAYOUT_FILE_VERSION = 1;
const APP = "SalaryApp";

export class LayoutFileError extends Error {}

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const clone = (v) => JSON.parse(JSON.stringify(v));

const dateStamp = (now) => {
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

/** The whole layout as a file. */
export function buildLayoutFile(layout, now = new Date()) {
  return {
    app: APP,
    kind: "layout",
    fileVersion: LAYOUT_FILE_VERSION,
    schemaVersion: layout.schemaVersion || LAYOUT_SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    layout: clone(layout),
  };
}

/** One page as a file. */
export function buildPageFile(layout, pageId, now = new Date()) {
  const page = layout.pages[pageId];
  if (!page) throw new LayoutFileError(t("המסך לא נמצא"));
  return {
    app: APP,
    kind: "page",
    fileVersion: LAYOUT_FILE_VERSION,
    schemaVersion: layout.schemaVersion || LAYOUT_SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    page: clone(page),
  };
}

/** File names stay ASCII: some share targets mangle Hebrew names. */
export function layoutFileName(file, now = new Date()) {
  return file.kind === "page"
    ? `salary-page-${dateStamp(now)}.json`
    : `salary-screens-${dateStamp(now)}.json`;
}

/** Walks a block tree. */
function eachBlock(block, fn) {
  if (!block) return;
  fn(block);
  (block.children || []).forEach((c) => eachBlock(c, fn));
}

function countBlocks(roots) {
  let blocks = 0;
  let scripts = 0;
  roots.forEach((root) =>
    eachBlock(root, (b) => {
      if (b === root) return;
      blocks += 1;
      if (b.type === "script") scripts += 1;
    }),
  );
  return { blocks, scripts };
}

/**
 * Reads a layout file's text. Returns
 *   { kind: "layout", layout, problems, summary } or
 *   { kind: "page", page, problems, summary }
 * where summary = { pages, blocks, scripts, titles }.
 * Unknown block types are dropped and listed in `problems`.
 * Throws LayoutFileError with a Hebrew message for files it can't use.
 */
export function parseLayoutFile(text, isKnownType) {
  let raw;
  try {
    raw = typeof text === "string" ? JSON.parse(text) : text;
  } catch {
    throw new LayoutFileError(t("הקובץ לא נקרא: זה לא קובץ מסכים"));
  }
  if (!isObject(raw)) throw new LayoutFileError(t("הקובץ לא נקרא: זה לא קובץ מסכים"));

  // A bare layout ({ tabs, pages }) is accepted too.
  if (!raw.kind && isObject(raw.pages) && Array.isArray(raw.tabs)) {
    raw = { app: APP, kind: "layout", fileVersion: 1, layout: raw };
  }
  if (raw.app !== APP || (raw.kind !== "layout" && raw.kind !== "page")) {
    throw new LayoutFileError(t("זה לא קובץ מסכים של האפליקציה"));
  }
  if ((raw.fileVersion || 1) > LAYOUT_FILE_VERSION || (raw.schemaVersion || 1) > LAYOUT_SCHEMA_VERSION) {
    throw new LayoutFileError(t("הקובץ נוצר בגרסה חדשה יותר של האפליקציה. כדאי לעדכן ולנסות שוב"));
  }

  if (raw.kind === "layout") {
    if (!isObject(raw.layout)) throw new LayoutFileError(t("הקובץ ריק"));
    const { layout, problems, usedDefault } = validateLayout(raw.layout, isKnownType);
    if (usedDefault) throw new LayoutFileError(t("אין בקובץ מסכים שאפשר להציג"));
    const titles = layout.tabs.map((id) => layout.pages[id].title || id);
    return {
      kind: "layout",
      layout,
      problems,
      summary: { pages: layout.tabs.length, titles, ...countBlocks(layout.tabs.map((id) => layout.pages[id].root)) },
    };
  }

  const page = raw.page;
  if (!isObject(page)) throw new LayoutFileError(t("הקובץ ריק"));
  const problems = [];
  const root = cleanBlock(page.root, isKnownType, problems, "page");
  if (!root) throw new LayoutFileError(t("אין בקובץ מסך שאפשר להציג"));
  const clean = { ...page, root, title: String(page.title || t("מסך מקובץ")) };
  if (!clean.tabLabel) clean.tabLabel = clean.title;
  return {
    kind: "page",
    page: clean,
    problems,
    summary: { pages: 1, titles: [clean.title], ...countBlocks([root]) },
  };
}

/** A short Hebrew description of a parsed file, for the confirm step. */
export function describeLayoutFile(parsed) {
  const { pages, titles, blocks, scripts } = parsed.summary;
  const lines = [
    parsed.kind === "page"
      ? t("מסך אחד: \"{0}\" ({1} רכיבים)", titles[0], blocks)
      : t("{0} מסכים: {1}", pages, titles.join(", ")),
  ];
  if (scripts) {
    lines.push(
      t("יש בקובץ {0}. סקריפט עם כפתור יכול לשנות משמרות והגדרות, אז כדאי לייבא רק מאנשים שסומכים עליהם.", scripts === 1 ? "סקריפט אחד" : t("{0} סקריפטים", scripts)),
    );
  }
  if (parsed.problems.length) lines.push(t("{0} רכיבים לא מוכרים בגרסה הזו ולא ייובאו.", parsed.problems.length));
  return lines.join("\n");
}

/** Gives every block in a tree a new id, so an imported copy never clashes. */
function renumber(block, makeId) {
  const out = { ...block, id: makeId() };
  if (block.children) out.children = block.children.map((c) => renumber(c, makeId));
  return out;
}

let counter = 0;
const defaultIds = () => {
  const stamp = Date.now().toString(36);
  return {
    page: () => `p${stamp}${(counter++).toString(36)}`,
    block: () => `b${stamp}${(counter++).toString(36)}`,
  };
};

/**
 * Adds pages to the layout as new tabs, with new page and block ids.
 * Returns { layout, pageIds }.
 */
export function addImportedPages(layout, pages, ids = defaultIds()) {
  const next = { ...layout, pages: { ...layout.pages }, tabs: [...layout.tabs] };
  const pageIds = [];
  pages.forEach((page) => {
    const pageId = ids.page();
    next.pages[pageId] = { ...clone(page), root: renumber(page.root, ids.block) };
    next.tabs.push(pageId);
    pageIds.push(pageId);
  });
  return { layout: next, pageIds };
}

/** The pages of a layout file that the app doesn't ship with. */
export const extraPages = (fileLayout, defaultLayout) =>
  fileLayout.tabs.filter((id) => !defaultLayout.pages[id]).map((id) => fileLayout.pages[id]);
