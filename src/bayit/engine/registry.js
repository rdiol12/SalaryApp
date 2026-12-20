/**
 * The block types the engine can draw. A layout may only use types that
 * are registered here, so a layout document can never run code of its own.
 *
 * registerBlock(type, {
 *   component,      // React component; gets the block's resolved props,
 *                   //   `block` (the raw node), and `children` (drawn)
 *   container,      // true if it draws child blocks
 *   label,          // name shown in the editor (later phases)
 *   group,          // "layout" | "basic" | "screen" | ...
 * })
 */

const registry = new Map();

export function registerBlock(type, def) {
  const kind = typeof def?.component;
  if (!type || (kind !== "function" && kind !== "object")) {
    throw new Error(`registerBlock: "${type}" needs a component`);
  }
  registry.set(type, { container: false, group: "basic", label: type, ...def, type });
}

export const getBlockDef = (type) => registry.get(type) || null;
export const isKnownBlockType = (type) => registry.has(type);
export const listBlockTypes = () => [...registry.values()];

/** For tests. */
export const clearRegistry = () => registry.clear();
