/**
 * Screens made of several cards (monthly, calendar, yearly) list their
 * cards as sections. A screen block's `sections` prop, { order, hidden },
 * says in which order to draw them and which to leave out.
 *
 * Sections not named in `order` keep their default place after the named
 * ones, so a card added in a later app version still shows up.
 */
export function orderSections(ids, sections) {
  const order = Array.isArray(sections?.order) ? sections.order : [];
  const hidden = new Set(Array.isArray(sections?.hidden) ? sections.hidden : []);
  const seen = new Set();
  const out = [];
  for (const id of [...order, ...ids]) {
    if (!ids.includes(id) || seen.has(id)) continue;
    seen.add(id);
    if (!hidden.has(id)) out.push(id);
  }
  return out;
}

/** Every section id in drawing order, hidden ones included. */
export function allSectionsInOrder(ids, sections) {
  return orderSections(ids, { order: sections?.order });
}
