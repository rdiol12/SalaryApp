import React from "react";
import { View, StyleSheet, Dimensions } from "react-native";
import Text from "../../../../shared/i18n/Text";
import { LineChart, BarChart, PieChart } from "react-native-chart-kit";
import { darkTheme as T, themedStyles } from "../../../../shared/theme.js";
import { isGlobalWorker } from "../../utils/employment.js";
import { t } from "../../../../shared/i18n";
import { weeklyChartData, normalizeSeries } from "../../utils/statCharts.js";

/**
 * `monthlyShifts` may mix jobs (the כל העבודות view): a shift that carries
 * its own job settings in `_config` uses them for overtime. `hoursOnly`
 * overrides the weekly chart's choice of hours over pay.
 */
export default function StatCharts({ monthlyShifts, config, chartWidth, hoursOnly: hoursOnlyProp }) {
  // Global (monthly salary) job: chart weekly hours, not weekly pay.
  const hoursOnly = hoursOnlyProp ?? isGlobalWorker(config);
  const width =
    chartWidth || Math.max(Dimensions.get("window").width - 32, 280);

  const { weeklyLabels, weeklyEarned, weeklyOvertime, typeCounts } =
    weeklyChartData(monthlyShifts, config, hoursOnly);

  const lineSeries = normalizeSeries(weeklyLabels, weeklyEarned);
  const barSeries = normalizeSeries(weeklyLabels, weeklyOvertime);

  const pieData = [
    { name: t("עבודה"), count: typeCounts.עבודה, color: T.accent },
    { name: t("שבת"), count: typeCounts.שבת, color: T.orange },
    { name: t("מחלה"), count: typeCounts.מחלה, color: T.red },
    { name: t("חופש"), count: typeCounts.חופש, color: T.green },
  ]
    .filter((p) => p.count > 0)
    .map((p) => ({
      name: p.name,
      count: p.count,
      color: p.color,
      legendFontColor: T.textSecondary,
      legendFontSize: 11,
    }));

  const hexToRgba = (hex, opacity = 1) => {
    if (!hex || hex[0] !== "#") return hex;
    const value = hex.replace("#", "");
    const bigint = parseInt(
      value.length === 3
        ? value
            .split("")
            .map((c) => c + c)
            .join("")
        : value,
      16,
    );
    const r = (bigint >> 16) & 255;
    const g = (bigint >> 8) & 255;
    const b = bigint & 255;
    return `rgba(${r}, ${g}, ${b}, ${opacity})`;
  };

  const chartConfig = {
    backgroundGradientFrom: T.cardBg,
    backgroundGradientTo: T.cardBg,
    color: (opacity = 1) => hexToRgba(T.accent, opacity),
    labelColor: (opacity = 1) => hexToRgba(T.textSecondary, opacity),
    decimalPlaces: 0,
    formatYLabel: (val) => {
      const n = Math.round(Number(val));
      return n >= 1000 ? `${Math.round(n / 1000)}K` : String(n);
    },
    propsForDots: {
      r: "3",
      strokeWidth: "1",
      stroke: T.accent,
    },
  };

  return (
    <View style={styles.section}>
      <Text style={styles.chartTitle}>{hoursOnly ? t("שעות שבועיות") : t("שכר שבועי")}</Text>
      <View style={styles.chartMirrorWrap}>
        <LineChart
          data={{
            labels: lineSeries.labels,
            datasets: [{ data: lineSeries.data }],
          }}
          width={width}
          height={200}
          chartConfig={chartConfig}
          bezier
          style={[styles.chart, styles.chartMirror]}
        />
      </View>

      <Text style={styles.chartTitle}>{t("שעות נוספות לפי שבוע")}</Text>
      <View style={styles.chartMirrorWrap}>
        <BarChart
          data={{
            labels: barSeries.labels,
            datasets: [{ data: barSeries.data }],
          }}
          width={width}
          height={200}
          chartConfig={chartConfig}
          fromZero
          style={[styles.chart, styles.chartMirror]}
        />
      </View>

      <Text style={styles.chartTitle}>{t("התפלגות סוגי משמרות")}</Text>
      {pieData.length > 0 ? (
        <PieChart
          data={pieData}
          width={width}
          height={200}
          chartConfig={chartConfig}
          accessor="count"
          backgroundColor="transparent"
          paddingLeft="10"
          absolute
          style={styles.chart}
        />
      ) : (
        <Text style={styles.chartEmpty}>{t("אין נתונים להצגה")}</Text>
      )}
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  section: {
    backgroundColor: T.cardBg,
    borderRadius: T.radiusLg,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: T.border,
    overflow: 'hidden',
  },
  chartTitle: {
    color: T.textSecondary,
    fontSize: 12,
    fontWeight: "600",
    marginTop: 6,
    marginBottom: 6,
    textAlign: "right",
  },
  chart: {
    borderRadius: T.radiusMd,
    marginBottom: 12,
  },
  // Double-mirror trick: outer scaleX(-1) + inner scaleX(-1) = net normal, fixes RTL text mirroring
  chartMirrorWrap: {
    transform: [{ scaleX: -1 }],
  },
  chartMirror: {
    transform: [{ scaleX: -1 }],
  },
  chartEmpty: {
    color: T.textMuted,
    fontSize: 12,
    textAlign: "center",
    paddingVertical: 12,
  },
}));
