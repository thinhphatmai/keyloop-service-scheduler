import { env } from '../../config/env.js'

// ISO 8601 in the workshop time zone, without milliseconds.
export function toWorkshopIso(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: env.workshop_time_zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
    timeZoneName: 'longOffset',
  }).formatToParts(date)
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)!.value
  // The offset reads "GMT+07:00", or just "GMT" for a zero offset.
  const offset = part('timeZoneName').slice(3) || '+00:00'

  return `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}:${part('second')}${offset}`
}

// The instant at which the workshop clock shows the given date (YYYY-MM-DD) and
// time (HH:mm).
export function fromWorkshopTime(date: string, time: string): Date {
  const local = `${date}T${time}:00`
  const offsetAt = (instant: Date) => toWorkshopIso(instant).slice(-6)
  const guess = new Date(`${local}${offsetAt(new Date(`${local}Z`))}`)

  // Read the offset again at the result, in case the zone changed it in between.
  return new Date(`${local}${offsetAt(guess)}`)
}

// Shared by all dealerships. The workshop is closed on Sundays.
const opening_time = '07:30:00'
const closing_time = '17:00:00'

export function isWithinWorkingHours(start: Date, end: Date): boolean {
  const [start_date, start_time] = toWorkshopIso(start).split('T')
  // Round up so that a fraction of a second past closing still counts.
  const rounded_end = new Date(Math.ceil(end.getTime() / 1000) * 1000)
  const [end_date, end_time] = toWorkshopIso(rounded_end).split('T')
  const weekday = new Date(`${start_date}T00:00:00Z`).getUTCDay()

  return (
    start < end &&
    start_date === end_date &&
    weekday !== 0 &&
    start_time!.slice(0, 8) >= opening_time &&
    end_time!.slice(0, 8) <= closing_time
  )
}

// The start times that let a service of this length finish before closing.
export function getStartTimeWindow(duration_minutes: number) {
  const [hours, minutes] = closing_time.split(':').map(Number)
  const latest = hours! * 60 + minutes! - duration_minutes
  const two_digits = (value: number) => String(value).padStart(2, '0')

  return {
    working_days: [
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday',
    ],
    earliest_start_time: opening_time.slice(0, 5),
    latest_start_time: `${two_digits(Math.floor(latest / 60))}:${two_digits(latest % 60)}`,
  }
}
