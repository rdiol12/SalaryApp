import Svg, { Rect, Line, Text as SvgText } from "react-native-svg";

// From gross to net, read right to left: each deduction steps down from
// where the last one ended. The scale starts near the net, so small
// deductions still show.
export default function Waterfall({ gross, steps, net, width = 320, height = 170, ink, red, green }) {
  const cols = steps.length + 2;
  const bw = width / cols;
  const lo = Math.max(0, net - (gross - net) * 1.2);
  const y = (v) => 12 + (height - 40) * (1 - (Math.max(v, lo) - lo) / (gross - lo || 1));
  const X = (i) => (cols - 1 - i) * bw;
  let level = gross;
  const bars = [{ label: "ברוטו", top: gross, bottom: 0, color: ink }];
  steps.forEach((s) => { bars.push({ label: s.short, top: level, bottom: level - s.value, color: red }); level -= s.value; });
  bars.push({ label: "נטו", top: net, bottom: 0, color: green });
  return (
    <Svg width={width} height={height}>
      {bars.map((b, i) => (
        <Rect key={i} x={X(i) + bw * 0.2} y={y(b.top)} width={bw * 0.6} height={Math.max(2, y(b.bottom) - y(b.top))} rx={4} fill={b.color} />
      ))}
      {bars.slice(0, -1).map((b, i) => (
        <Line key={"l" + i} x1={X(i) + bw * 0.2} x2={X(i + 1) + bw * 0.8} y1={y(i === 0 ? b.top : b.bottom)} y2={y(i === 0 ? b.top : b.bottom)} stroke={ink} strokeOpacity={0.25} strokeDasharray="3 3" />
      ))}
      {bars.map((b, i) => (
        i > 0 && i < bars.length - 1 ? <SvgText key={"v" + i} x={X(i) + bw / 2} y={y(b.top) - 6} fontSize={11} fontWeight="700" fill={red} textAnchor="middle">{"₪" + Math.round(b.top - b.bottom)}</SvgText> : null
      ))}
      {bars.map((b, i) => (
        <SvgText key={"t" + i} x={X(i) + bw / 2} y={height - 8} fontSize={11} fill={ink} fillOpacity={0.6} textAnchor="middle">{b.label}</SvgText>
      ))}
    </Svg>
  );
}
