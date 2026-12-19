import Svg, { Circle, Path, Line, G, Text as SvgText } from "react-native-svg";

// A 24-hour clock face: midnight at the top, the shift as a glowing arc,
// and a needle on the current time.
const polar = (cx, cy, r, h) => {
  const a = ((h / 24) * 360 - 90) * (Math.PI / 180);
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
};
const arc = (cx, cy, r, h0, h1) => {
  const span = ((h1 - h0 + 24) % 24) || 0.001;
  const [x0, y0] = polar(cx, cy, r, h0);
  const [x1, y1] = polar(cx, cy, r, h0 + span);
  return `M${x0},${y0} A${r},${r} 0 ${span > 12 ? 1 : 0} 1 ${x1},${y1}`;
};

export default function Dial({ size = 300, start, now, planned, colors }) {
  const c = size / 2;
  const r = c - 26;
  const [nx, ny] = polar(c, c, r + 6, now);
  const [hx, hy] = polar(c, c, r - 38, now);
  return (
    <Svg width={size} height={size}>
      <Circle cx={c} cy={c} r={r} stroke={colors.track} strokeWidth={18} fill="none" />
      {planned != null ? <Path d={arc(c, c, r, start, planned)} stroke={colors.planned} strokeWidth={18} fill="none" strokeLinecap="round" /> : null}
      {start != null ? <Path d={arc(c, c, r, start, now)} stroke={colors.glow} strokeWidth={30} strokeOpacity={0.18} fill="none" strokeLinecap="round" /> : null}
      {start != null ? <Path d={arc(c, c, r, start, now)} stroke={colors.arc} strokeWidth={18} fill="none" strokeLinecap="round" /> : null}
      {Array.from({ length: 24 }, (_, h) => {
        const [x0, y0] = polar(c, c, r - 18, h);
        const [x1, y1] = polar(c, c, r - (h % 6 === 0 ? 30 : 24), h);
        return <Line key={h} x1={x0} y1={y0} x2={x1} y2={y1} stroke={colors.tick} strokeWidth={h % 6 === 0 ? 2.5 : 1.2} strokeLinecap="round" />;
      })}
      {[0, 6, 12, 18].map((h) => {
        const [x, y] = polar(c, c, r - 46, h);
        return <SvgText key={h} x={x} y={y + 5} fontSize={13} fontWeight="700" fill={colors.label} textAnchor="middle">{String(h).padStart(2, "0")}</SvgText>;
      })}
      <G>
        <Line x1={hx} y1={hy} x2={nx} y2={ny} stroke={colors.needle} strokeWidth={3} strokeLinecap="round" />
        <Circle cx={nx} cy={ny} r={8} fill={colors.needle} />
        <Circle cx={nx} cy={ny} r={3} fill={colors.bg} />
      </G>
    </Svg>
  );
}
