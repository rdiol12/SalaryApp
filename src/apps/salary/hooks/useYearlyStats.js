import { useMemo } from "react";
import { computeYearlyStats } from "../utils/yearlyStats.js";

/**
 * Hook to aggregate shifts into yearly and monthly stats efficiently.
 * The math is computeYearlyStats (utils/yearlyStats.js), which the
 * sandbox's yearly screen uses too.
 */
export default function useYearlyStats(
  shifts,
  config,
  selectedYear,
  calculateEarned,
) {
  return useMemo(
    () => computeYearlyStats(shifts, config, selectedYear, calculateEarned),
    [shifts, config, selectedYear, calculateEarned],
  );
}
