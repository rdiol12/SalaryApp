/**
 * The number card a user marked "show on the widget". Its title and value
 * go into the widget snapshot (widgetData.js) as card: { label, value },
 * and the iOS widget shows them in place of the month's net.
 */
import { resolveProps } from "./dataContext.js";
import { formatValue } from "./fields.js";

function* walk(block) {
  if (!block || typeof block !== "object") return;
  yield block;
  for (const child of block.children || []) yield* walk(child);
}

/** The first marked, visible number card, in tab order. */
export function findWidgetCard(layout) {
  if (!layout?.pages) return null;
  const ids = [...(layout.tabs || []), ...Object.keys(layout.pages).filter((id) => !(layout.tabs || []).includes(id))];
  for (const id of ids) {
    for (const b of walk(layout.pages[id]?.root)) {
      if (b.type === "statCard" && b.props?.onWidget && !b.hidden) return b;
    }
  }
  return null;
}

/** { label, value } as text, or null when no card is marked. */
export function widgetCardOf(layout, data) {
  const block = findWidgetCard(layout);
  if (!block) return null;
  const p = resolveProps(block.props, data);
  const label = p.label === undefined || p.label === null ? "" : String(p.label);
  return { label: label.slice(0, 40), value: formatValue(p.value, p.format || "number").slice(0, 20) };
}
