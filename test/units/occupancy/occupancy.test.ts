import { describe, expect, it } from 'vitest'
import {
  getHeldUntil,
  isFree,
  overlaps,
} from '../../../src/lib/utils/occupancy.js'

const at = (time: string) => new Date(`2030-01-07T${time}:00+07:00`)

function heldUntil(
  now: string,
  {
    start = '08:00',
    end = '09:00',
    started = null as string | null,
    completed = null as string | null,
  } = {},
) {
  return getHeldUntil(
    {
      scheduled_start_at: at(start),
      scheduled_end_at: at(end),
      started_at: started ? at(started) : null,
      completed_at: completed ? at(completed) : null,
    },
    at(now),
  )
}

describe('getHeldUntil', () => {
  it('trusts the schedule when the job has not started', () => {
    expect(heldUntil('07:00')).toEqual(at('09:00'))
    // A missed appointment is not treated as running late.
    expect(heldUntil('09:50')).toEqual(at('09:00'))
  })

  it('trusts the schedule while the job is within its time', () => {
    expect(heldUntil('08:40', { started: '08:00' })).toEqual(at('09:00'))
    expect(heldUntil('09:00', { started: '08:00' })).toEqual(at('09:00'))
  })

  it('adds the allowance to the end of an overrunning job', () => {
    expect(heldUntil('09:10', { started: '08:00' })).toEqual(at('09:30'))
    expect(heldUntil('09:30', { started: '08:00' })).toEqual(at('09:30'))
  })

  it('counts the allowance from now once it has passed', () => {
    expect(heldUntil('09:50', { started: '08:00' })).toEqual(at('10:20'))
  })

  it('pushes the finish back when the job starts late', () => {
    expect(heldUntil('08:55', { started: '08:50' })).toEqual(at('09:50'))
    expect(heldUntil('10:00', { started: '08:50' })).toEqual(at('10:20'))
  })

  it('releases at completion, but not later than the scheduled end', () => {
    const early = { started: '08:00', completed: '08:40' }
    const late = { started: '08:00', completed: '09:20' }

    expect(heldUntil('09:30', early)).toEqual(at('08:40'))
    expect(heldUntil('09:30', late)).toEqual(at('09:00'))
  })

  it.each([
    // A third below 30 minutes, half from 30, rounded up to a minute.
    ['08:29', '08:39'],
    ['08:30', '08:45'],
    ['08:45', '09:08'],
    ['08:02', '08:03'],
  ])('allows a job ending at %s to run until %s', (end, expected) => {
    const just_after = new Date(at(end).getTime() + 1000)
    expect(
      getHeldUntil(
        {
          scheduled_start_at: at('08:00'),
          scheduled_end_at: at(end),
          started_at: at('08:00'),
          completed_at: null,
        },
        just_after,
      ),
    ).toEqual(at(expected))
  })
})

describe('overlaps', () => {
  // Booked from 08:00 to 09:00.
  function blocks(
    start: string,
    end: string,
    { now = '07:00', started = false, completed = null as string | null } = {},
  ) {
    return overlaps(
      {
        scheduled_start_at: at('08:00'),
        scheduled_end_at: at('09:00'),
        started_at: started ? at('08:00') : null,
        completed_at: completed ? at(completed) : null,
      },
      at(start),
      at(end),
      at(now),
    )
  }

  it('detects shared time but not back-to-back appointments', () => {
    expect(blocks('08:30', '09:30')).toBe(true)
    expect(blocks('07:30', '08:01')).toBe(true)
    expect(blocks('09:00', '09:30')).toBe(false)
    expect(blocks('07:30', '08:00')).toBe(false)
  })

  it('keeps blocking while the job overruns', () => {
    const late = { now: '09:10', started: true }

    expect(blocks('09:15', '09:45', late)).toBe(true)
    expect(blocks('09:30', '10:00', late)).toBe(false)
  })

  it('releases at completion', () => {
    expect(blocks('08:39', '09:00', { completed: '08:40' })).toBe(true)
    expect(blocks('08:40', '09:00', { completed: '08:40' })).toBe(false)
    // Completed before it was due to start.
    expect(blocks('07:00', '08:30', { completed: '07:30' })).toBe(false)
  })
})

describe('isFree', () => {
  const booked = (start: string, end: string) => ({
    scheduled_start_at: at(start),
    scheduled_end_at: at(end),
    started_at: null,
    completed_at: null,
  })
  const appointments = [booked('08:00', '09:00'), booked('10:00', '11:00')]
  const free = (start: string, end: string) =>
    isFree(appointments, at(start), at(end), at('07:00'))

  it('is free only when no appointment is in the way', () => {
    expect(free('09:00', '10:00')).toBe(true)
    expect(free('09:30', '10:01')).toBe(false)
    expect(isFree([], at('09:00'), at('10:00'), at('07:00'))).toBe(true)
  })
})
