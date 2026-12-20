import { useMemo } from "react";
import { getJobs, getJobConfig } from "../../apps/salary/utils/jobs.js";
import useWorkAlert from "./useWorkAlert.js";
import useDailyTargetReminder from "./useDailyTargetReminder.js";
import { shiftAlertJobId } from "./shiftAlertJob.js";

/**
 * The shift alerts, run by the main app (plan phase 5) from the stored
 * config and shifts, whatever salary screen is open (old or sandbox):
 * the "reached N hours" alerts with the boss-approved marks, and the
 * daily target notification. The clock bar only shows what this returns.
 *
 *   clock:        the shared useShiftClock()
 *   fullConfig:   the stored config with every job
 *   shiftsByJob:  the stored shifts of each job
 *   activeJobId:  the job on screen
 */
export default function useShiftAlerts({ clock, fullConfig, shiftsByJob, activeJobId }) {
  const jobIds = getJobs(fullConfig).map((j) => j.id);
  const jobId = shiftAlertJobId({ clockedIn: clock.clockedIn, clockJobId: clock.jobId, activeJobId, jobIds });
  const config = useMemo(() => getJobConfig(fullConfig, jobId), [fullConfig, jobId]);
  const shifts = shiftsByJob?.[jobId] || {};
  const work = useWorkAlert({ clockedIn: clock.clockedIn, startTime: clock.startTime, config, shifts });
  const { target, reachedAt } = useDailyTargetReminder({ config, shifts, clockedIn: clock.clockedIn, startTime: clock.startTime });
  return { ...work, target, reachedAt, jobId };
}
