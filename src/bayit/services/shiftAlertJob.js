/**
 * Which job the shift alerts follow: the job the shift clock was started
 * for while clocked in (even if another job is on screen), else the job on
 * screen. Plain logic so it can be tested without React.
 */
export function shiftAlertJobId({ clockedIn, clockJobId, activeJobId, jobIds = [] }) {
  if (clockedIn && clockJobId && jobIds.includes(clockJobId)) return clockJobId;
  return activeJobId;
}
