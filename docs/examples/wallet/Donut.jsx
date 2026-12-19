import Svg, { Path, Circle } from "react-native-svg";

// Rings of spending by kind, with a small gap between each part.
export default function Donut({ parts, size = 150, width = 20, gap = 4 }) {
  const c = size / 2;
  const r = c - width / 2;
  const total = parts.reduce((a, p) => a + p.value, 0) || 1;
  let at = 0;
  const point = (deg) => {
    const a = (deg - 90) * (Math.PI / 180);
    return [c + r * Math.cos(a), c + r * Math.sin(a)];
  };
  return (
    <Svg width={size} height={size}>
      <Circle cx={c} cy={c} r={r} stroke="#E4EAE6" strokeWidth={width} fill="none" />
      {parts.map((p) => {
        const sweep = (p.value / total) * 360;
        const a0 = at + gap / 2;
        const a1 = at + Math.max(sweep - gap / 2, gap / 2 + 0.5);
        at += sweep;
        const [x0, y0] = point(a0);
        const [x1, y1] = point(a1);
        return <Path key={p.key} d={`M${x0},${y0} A${r},${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1},${y1}`} stroke={p.color} strokeWidth={width} fill="none" strokeLinecap="round" />;
      })}
    </Svg>
  );
}
