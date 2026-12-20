/**
 * The tree of a React app arrives whole the first time, and after that only
 * what changed: a part that is as it was comes as { $: id }. applyTree puts
 * the earlier objects back in those places, so unchanged parts stay the very
 * same objects and are not drawn again (MiniNode is memoized on its node).
 *
 * known: Map id -> node, kept by the caller between calls.
 * Returns the tree, or null when a part is missing (ask the sandbox for all
 * of it: { type: "resync" }).
 */
const PRUNE_AT = 6000;

export function applyTree(known, list, patch) {
  if (!patch) known.clear();
  let missing = false;
  const build = (n) => {
    if (typeof n !== "object" || n === null) return n;
    if (n.$ !== undefined) {
      const old = known.get(n.$);
      if (!old) missing = true;
      return old;
    }
    if (n.children) n.children = n.children.map(build);
    known.set(n.id, n);
    return n;
  };
  const tree = (list || []).map(build);
  if (missing) {
    // Nothing built on a broken copy: wait for the whole tree.
    known.clear();
    return null;
  }
  // Parts that left the screen are forgotten once enough of them pile up.
  if (known.size > PRUNE_AT) {
    known.clear();
    const keep = (n) => {
      if (typeof n !== "object" || n === null) return;
      known.set(n.id, n);
      (n.children || []).forEach(keep);
    };
    tree.forEach(keep);
  }
  return tree;
}

/**
 * For tests: keeps the tree the way the app does. take(msg) for every message
 * from the sandbox, tree() for what is on screen now.
 */
export function treeKeeper() {
  const known = new Map();
  let tree;
  return {
    take(m) {
      if (m?.type !== "tree") return;
      const next = applyTree(known, JSON.parse(JSON.stringify(m.tree)), m.patch === true);
      if (next) tree = next;
    },
    tree: () => tree,
  };
}
