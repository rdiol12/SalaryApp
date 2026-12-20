/**
 * The chart block: bars or a line over a list of { label, value }.
 *
 * The list comes from a ready series (net per week, hours per day, net per
 * month; see CHART_SERIES) or, from a script, as the `data` prop:
 *   api.block("chart", { title: "...", data: [{ label: "א", value: 3 }], kind: "line" })
 */
import React, { useState } from "react";
import { View } from "react-native";
import Svg, { Rect, Polyline, Circle, Line } from "react-native-svg";
import Text from "../../../shared/i18n/Text";
import { t } from "../../../shared/i18n";
import { registerBlock } from "../registry.js";
import { readPath } from "../paths.js";
import { CHART_SERIES, formatValue } from "../fields.js";
import { darkTheme as T, flip } from "../../../shared/theme.js";
import { newBlockId } from "./basic.js";

const HEIGHT = 140;

/** Keeps only usable points. Pure. */
export function chartPoints(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((p) => p && typeof p === "object")
    .map((p, i) => ({ label: String(p.label ?? i + 1), value: Number(p.value) || 0 }))
    .slice(0, 60);
}

function ChartBlock({ title, series = "month.byWeek", data, kind = "bar", format, color, engine }) {
  const [width, setWidth] = useState(0);
  const preset = CHART_SERIES.find((s) => s.path === series);
  const points = chartPoints(data ?? (engine ? readPath(engine.data, series) : []));
  const fmt = format || preset?.format || "number";
  const tint = (color && T[color]) || T.accent;
  const max = Math.max(1, ...points.map((p) => p.value));
  const total = points.reduce((sum, p) => sum + p.value, 0);
  const n = points.length;
  const slot = n ? width / n : 0;
  const y = (v) => HEIGHT - (Math.max(v, 0) / max) * (HEIGHT - 8);
  // Labels: at most about 8 under the chart.
  const every = Math.max(1, Math.ceil(n / 8));

  return (
    <View
      style={{ backgroundColor: T.cardBg, borderRadius: T.radiusMd, padding: 14, gap: 8, borderWidth: 1, borderColor: T.border }}
    >
      <View style={flip({ flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "baseline" })}>
        <Text style={flip({ color: T.textSecondary, fontSize: 14, fontWeight: "600", textAlign: "right" })}>
          {title || (preset ? t(preset.label) : t("גרף"))}
        </Text>
        {n ? <Text style={{ color: tint, fontSize: 15, fontWeight: "800" }}>{formatValue(total, fmt)}</Text> : null}
      </View>
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height: HEIGHT }}>
        {!n ? (
          <Text style={{ color: T.textSecondary, textAlign: "center", marginTop: HEIGHT / 2 - 10 }}>{t("אין עדיין נתונים")}</Text>
        ) : width ? (
          <Svg width={width} height={HEIGHT}>
            <Line x1={0} y1={HEIGHT - 0.5} x2={width} y2={HEIGHT - 0.5} stroke={T.border} strokeWidth={1} />
            {kind === "line" ? (
              <>
                <Polyline
                  points={points.map((p, i) => `${slot * i + slot / 2},${y(p.value)}`).join(" ")}
                  fill="none"
                  stroke={tint}
                  strokeWidth={2.5}
                  strokeLinejoin="round"
                />
                {points.map((p, i) => (
                  <Circle key={i} cx={slot * i + slot / 2} cy={y(p.value)} r={3} fill={tint} />
                ))}
              </>
            ) : (
              points.map((p, i) => {
                const bw = Math.max(2, Math.min(slot * 0.6, 36));
                return (
                  <Rect
                    key={i}
                    x={slot * i + (slot - bw) / 2}
                    y={y(p.value)}
                    width={bw}
                    height={HEIGHT - y(p.value)}
                    rx={Math.min(4, bw / 3)}
                    fill={tint}
                  />
                );
              })
            )}
          </Svg>
        ) : null}
      </View>
      {n ? (
        // Labels go left to right like the bars, in both languages.
        <View style={{ flexDirection: "row" }}>
          {points.map((p, i) => (
            <Text
              key={i}
              numberOfLines={1}
              style={{ width: slot || undefined, flex: slot ? undefined : 1, textAlign: "center", fontSize: 11, color: T.textSecondary }}
            >
              {i % every === 0 ? p.label : ""}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

registerBlock("chart", {
  component: ChartBlock,
  group: "basic",
  label: "גרף",
  describe: (b) =>
    t("גרף · {0}", b.props?.title || t(CHART_SERIES.find((s) => s.path === b.props?.series)?.label || "גרף")),
  fields: [
    { key: "title", label: "כותרת", type: "text" },
    {
      key: "series",
      label: "מה מציגים",
      type: "select",
      options: CHART_SERIES.map((s) => ({ value: s.path, label: s.label })),
    },
    {
      key: "kind",
      label: "סוג",
      type: "select",
      options: [
        { value: "bar", label: "עמודות" },
        { value: "line", label: "קו" },
      ],
    },
    { key: "color", label: "צבע", type: "color" },
  ],
  create: () => ({
    id: newBlockId(),
    type: "chart",
    props: { title: "", series: "month.byWeek", kind: "bar", color: "accent" },
  }),
});
