/** Reads "a.b.c" from the context; undefined when any step is missing. */
export function readPath(data, path) {
  if (typeof path !== "string" || !path) return undefined;
  let cur = data;
  for (const part of path.split(".")) {
    if (cur === null || cur === undefined) return undefined;
    if (!Object.prototype.hasOwnProperty.call(Object(cur), part)) return undefined;
    cur = cur[part];
  }
  return cur;
}
