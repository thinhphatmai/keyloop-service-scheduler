export interface OccupancyTimes {
  scheduled_start_at: Date
  scheduled_end_at: Date
  started_at: Date | null
  completed_at: Date | null
}

const minute_ms = 60 * 1000

// How late a job is expected to run: a third of its scheduled length when that
// is under 30 minutes, otherwise half, rounded up to a minute. An assumption.
function lateAllowanceMs({
  scheduled_start_at,
  scheduled_end_at,
}: OccupancyTimes) {
  const minutes =
    (scheduled_end_at.getTime() - scheduled_start_at.getTime()) / minute_ms

  return Math.ceil(minutes / (minutes < 30 ? 3 : 2)) * minute_ms
}

// Until when this appointment keeps its service bay and technician.
export function getHeldUntil(appointment: OccupancyTimes, now: Date): Date {
  const { scheduled_end_at, started_at, completed_at } = appointment

  // Completed: released at completion, and never later than planned.
  if (completed_at) {
    return completed_at < scheduled_end_at ? completed_at : scheduled_end_at
  }

  // Not started: trust the schedule.
  if (!started_at) return scheduled_end_at

  // A late start pushes the finish back: the job still needs its full length.
  const duration_ms =
    scheduled_end_at.getTime() - appointment.scheduled_start_at.getTime()
  const planned_end = new Date(
    Math.max(scheduled_end_at.getTime(), started_at.getTime() + duration_ms),
  )
  if (now <= planned_end) return planned_end

  // Overrunning: expect it to finish within the allowance after that.
  const allowance_ms = lateAllowanceMs(appointment)
  const expected_end = new Date(planned_end.getTime() + allowance_ms)
  if (expected_end >= now) return expected_end

  // Even that has passed, so count the allowance again from now.
  return new Date(now.getTime() + allowance_ms)
}

// Whether this appointment stands in the way of one from start to end.
export function overlaps(
  appointment: OccupancyTimes,
  start: Date,
  end: Date,
  now: Date,
): boolean {
  const { scheduled_start_at } = appointment
  const held_until = getHeldUntil(appointment, now)

  return (
    // Half-open ranges: back-to-back appointments don't overlap.
    start < held_until &&
    end > scheduled_start_at &&
    // Completed before it was due to start, so it holds nothing.
    held_until > scheduled_start_at
  )
}

// Whether a bay or technician with these appointments can take start to end.
export function isFree(
  appointments: OccupancyTimes[],
  start: Date,
  end: Date,
  now: Date,
): boolean {
  return !appointments.some((appointment) =>
    overlaps(appointment, start, end, now),
  )
}
