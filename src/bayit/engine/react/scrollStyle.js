/**
 * A <ScrollView style={{ padding: 16 }}> in an app: on the web the padding
 * goes around the content, but on the phone the content keeps its full width
 * and is only pushed aside, so it is wider than the screen. The page then
 * slides sideways under the finger and can stay shifted, like a web page
 * that is too wide.
 *
 * So the padding moves to where the phone wants it (around the content),
 * and a list that scrolls up and down never moves sideways.
 */
const flat = (style) => {
  if (Array.isArray(style)) return style.reduce((a, s) => Object.assign(a, flat(s)), {});
  return style && typeof style === "object" ? { ...style } : {};
};

export function scrollProps(props = {}) {
  const style = flat(props.style);
  const pad = {};
  for (const key of Object.keys(style)) {
    if (/^padding/.test(key)) {
      pad[key] = style[key];
      delete style[key];
    }
  }
  const out = { ...props, style };
  if (Object.keys(pad).length) out.contentContainerStyle = { ...pad, ...flat(props.contentContainerStyle) };
  if (!props.horizontal) {
    out.directionalLockEnabled = true;
    out.alwaysBounceHorizontal = false;
    if (out.showsHorizontalScrollIndicator === undefined) out.showsHorizontalScrollIndicator = false;
  }
  return out;
}
