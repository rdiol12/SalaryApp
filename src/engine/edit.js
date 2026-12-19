/**
 * Changes the layout editor makes. Each takes a layout and returns a new
 * one; the input is never changed.
 */
import { allSectionsInOrder } from "./sections.js";

const clone = (v) => JSON.parse(JSON.stringify(v));

const swap = (list, index, dir) => {
  const to = index + dir;
  if (index < 0 || to < 0 || to >= list.length) return list;
  const out = list.slice();
  [out[index], out[to]] = [out[to], out[index]];
  return out;
};

export function findBlock(block, id) {
  if (!block) return null;
  if (block.id === id) return block;
  for (const child of block.children || []) {
    const found = findBlock(child, id);
    if (found) return found;
  }
  return null;
}

/** The block's parent in the tree, or null for the root. */
export function findParent(block, id) {
  for (const child of block?.children || []) {
    if (child.id === id) return block;
    const found = findParent(child, id);
    if (found) return found;
  }
  return null;
}

const withPage = (layout, pageId, change) => {
  if (!layout.pages[pageId]) return layout;
  const next = clone(layout);
  change(next.pages[pageId]);
  return next;
};

/** Moves a tab one place; dir -1 = earlier in the list, +1 = later. */
export function moveTab(layout, pageId, dir) {
  const index = layout.tabs.indexOf(pageId);
  const tabs = swap(layout.tabs, index, dir);
  return tabs === layout.tabs ? layout : { ...layout, tabs };
}

/** Moves a block one place among its siblings. */
export function moveBlock(layout, pageId, blockId, dir) {
  return withPage(layout, pageId, (page) => {
    const parent = findParent(page.root, blockId);
    if (!parent) return;
    const index = parent.children.findIndex((c) => c.id === blockId);
    parent.children = swap(parent.children, index, dir);
  });
}

export function setBlockHidden(layout, pageId, blockId, hidden) {
  return withPage(layout, pageId, (page) => {
    const block = findBlock(page.root, blockId);
    if (!block || block === page.root) return;
    if (hidden) block.hidden = true;
    else delete block.hidden;
  });
}

/** Moves a card inside a screen block (see sections.js). */
export function moveSection(layout, pageId, blockId, sectionIds, sectionId, dir) {
  return withPage(layout, pageId, (page) => {
    const block = findBlock(page.root, blockId);
    if (!block) return;
    const props = block.props || {};
    const order = allSectionsInOrder(sectionIds, props.sections);
    const moved = swap(order, order.indexOf(sectionId), dir);
    block.props = { ...props, sections: { ...props.sections, order: moved } };
  });
}

export function setSectionHidden(layout, pageId, blockId, sectionId, hidden) {
  return withPage(layout, pageId, (page) => {
    const block = findBlock(page.root, blockId);
    if (!block) return;
    const props = block.props || {};
    const current = new Set(props.sections?.hidden || []);
    if (hidden) current.add(sectionId);
    else current.delete(sectionId);
    block.props = { ...props, sections: { ...props.sections, hidden: [...current] } };
  });
}

/** Puts one page back the way the default layout has it. */
export function resetPage(layout, defaultLayout, pageId) {
  if (!defaultLayout.pages[pageId]) return layout;
  return { ...layout, pages: { ...layout.pages, [pageId]: clone(defaultLayout.pages[pageId]) } };
}
