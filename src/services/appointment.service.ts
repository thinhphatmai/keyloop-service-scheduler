import { Prisma } from '../infra/prisma-client/client.js'
import { getPrismaClient, isDatabaseUnavailable } from '../infra/prisma.js'
import { AppError } from '../lib/types/app-error.type.js'
import type { AppointmentInput } from '../lib/types/appointment.type.js'
import { getHeldUntil, isFree } from '../lib/utils/occupancy.js'
import { pickRandom } from '../lib/utils/random.js'
import {
  cancelAppointmentUnderLock,
  completeAppointmentUnderLock,
  createAppointmentUnderLock,
  findAdminByUserId,
  findAppointmentDealership,
  findAppointmentState,
  findAssignedAppointment,
  findBays,
  findCancellationState,
  findCustomerByUserId,
  findOwnAppointmentDealership,
  findDelayedAppointmentIds,
  findQualifiedTechnicians,
  findTechnicianByUserId,
  getBookingConflict,
  hasActiveResourceConflict,
  hasQualifiedTechnician,
  hasServiceBay,
  hasVehicleConflict,
  lockDealership,
  lockVehicle,
  startAppointmentUnderLock,
} from '../models/appointment.model.js'
import {
  findDealershipById,
  findServiceTypeById,
} from '../models/catalog.model.js'
import {
  getStartTimeWindow,
  isWithinWorkingHours,
  toWorkshopIso,
} from '../lib/utils/workshop-time.js'
import { findCustomerId } from '../models/customer.model.js'

// How far ahead a booking may start. An assumption: it covers a "come back in
// three months" reminder without holding resources for much longer.
const max_advance_days = 90
const max_advance_ms = max_advance_days * 24 * 60 * 60 * 1000

export interface BookedAppointment {
  id: number
  dealership: { id: number; name: string }
  service_type: { id: number; name: string; duration_minutes: number }
  vehicle_license_plate: string
  service_bay: { id: number; code: string }
  technician: { id: number; full_name: string }
  scheduled_start_at: string
  scheduled_end_at: string
}

function isAppointmentDatabaseUnavailable(error: unknown): boolean {
  // P2028 can occur if waiting for the dealership lock exhausts the transaction.
  return (
    (error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2028') ||
    isDatabaseUnavailable(error)
  )
}

export async function bookAppointment(
  user_id: number,
  input: AppointmentInput,
): Promise<BookedAppointment> {
  try {
    // The token carries users.id, but an appointment needs customers.id. The roles
    // in the token can also be up to an hour old, so check the record itself.
    const customer_id = await findCustomerId(user_id)
    if (customer_id === null) {
      throw new AppError('FORBIDDEN', 403, 'You do not have access')
    }

    // The schema only checks the format. A start must still be ahead of us.
    const now_ms = Date.now()
    const scheduled_start_ms = input.scheduled_start_at.getTime()
    if (scheduled_start_ms <= now_ms) {
      throw new AppError(
        'VALIDATION_DTO_FAILED',
        400,
        'The appointment must start in the future',
      )
    }
    if (scheduled_start_ms > now_ms + max_advance_ms) {
      throw new AppError(
        'VALIDATION_DTO_FAILED',
        400,
        `The appointment can start at most ${max_advance_days} days ahead`,
      )
    }

    // Both ids come from the client. Their records are needed later for the
    // response, and the service duration decides when the appointment ends.
    const [dealership, service_type] = await Promise.all([
      findDealershipById(input.dealership_id),
      findServiceTypeById(input.service_type_id),
    ])
    if (!dealership) {
      throw new AppError('DEALERSHIP_NOT_FOUND', 404, 'Dealership not found')
    }
    if (!service_type) {
      throw new AppError(
        'SERVICE_TYPE_NOT_FOUND',
        404,
        'Service type not found',
      )
    }

    // Refuse early when no time could ever work, so the customer doesn't keep
    // trying other slots.
    const [has_bay, has_technician] = await Promise.all([
      hasServiceBay(dealership.id),
      hasQualifiedTechnician(dealership.id, service_type.id),
    ])
    if (!has_bay || !has_technician) {
      throw new AppError(
        'SERVICE_NOT_OFFERED',
        422,
        'This dealership does not offer the selected service',
      )
    }

    // The end comes from the service duration, never from the client. The whole
    // appointment must fit in the opening hours, not only its start.
    const scheduled_end_at = new Date(
      scheduled_start_ms + service_type.duration_minutes * 60 * 1000,
    )
    if (!isWithinWorkingHours(input.scheduled_start_at, scheduled_end_at)) {
      const window = getStartTimeWindow(service_type.duration_minutes)
      throw new AppError(
        'OUTSIDE_WORKING_HOURS',
        422,
        `Bookings are accepted Monday to Saturday. For this service, start between ${window.earliest_start_time} and ${window.latest_start_time}.`,
        window,
      )
    }

    // Everything that depends on other bookings runs under the dealership's
    // write lock, taken before reading, so it stays true until we commit. The
    // checks above don't depend on other bookings and stay outside.
    const { id, bay, technician } = await getPrismaClient().$transaction(
      async (tx) => {
        await lockDealership(tx, dealership.id)

        // A vehicle can't have two appointments at once, at any dealership. The
        // lock is per dealership, so requests at two dealerships can both pass
        // here and the database constraint stops the second insert.
        // The message says nothing about whose appointment it is.
        const vehicle_is_booked = await hasVehicleConflict(
          tx,
          input.vehicle_license_plate,
          input.scheduled_start_at,
          scheduled_end_at,
        )
        if (vehicle_is_booked) {
          throw new AppError(
            'VEHICLE_ALREADY_BOOKED',
            409,
            'This vehicle already has an appointment at that time',
          )
        }

        const now = new Date()
        // One after the other: a transaction has a single connection.
        const bays = await findBays(
          tx,
          dealership.id,
          input.scheduled_start_at,
          scheduled_end_at,
        )
        const technicians = await findQualifiedTechnicians(
          tx,
          dealership.id,
          service_type.id,
          input.scheduled_start_at,
          scheduled_end_at,
        )

        // Keep those with nothing in the way, counting jobs that are running late.
        const free_bays = bays.filter((bay) =>
          isFree(
            bay.appointments,
            input.scheduled_start_at,
            scheduled_end_at,
            now,
          ),
        )
        const free_technicians = technicians.filter((technician) =>
          isFree(
            technician.appointments,
            input.scheduled_start_at,
            scheduled_end_at,
            now,
          ),
        )

        // Say which one is missing; the customer needs another time either way.
        const missing = [
          free_bays.length === 0 && 'service bay',
          free_technicians.length === 0 && 'technician',
        ].filter(Boolean)
        if (missing.length > 0) {
          throw new AppError(
            'SLOT_UNAVAILABLE',
            409,
            `No ${missing.join(' or ')} is available at that time`,
          )
        }

        // Chosen at random so that concurrent requests spread out instead of all
        // taking the same bay and technician.
        const bay = pickRandom(free_bays)
        const technician = pickRandom(free_technicians)

        // Saved before the lock is released, so the next booking sees it.
        const appointment = await createAppointmentUnderLock(tx, {
          customer_id,
          vehicle_license_plate: input.vehicle_license_plate,
          service_type_id: service_type.id,
          dealership_id: dealership.id,
          service_bay_id: bay.id,
          technician_id: technician.id,
          scheduled_start_at: input.scheduled_start_at,
          scheduled_end_at,
        })
        if (!appointment) {
          throw new AppError(
            'SLOT_UNAVAILABLE',
            409,
            'No technician is available at that time',
          )
        }

        return { id: appointment.id, bay, technician }
      },
    )

    // The plate goes back the way the customer typed it; the database keeps
    // the normalized form. Times are shown in the workshop time zone.
    return {
      id,
      dealership,
      service_type,
      vehicle_license_plate: input.vehicle_license_plate_display,
      service_bay: { id: bay.id, code: bay.code },
      technician: { id: technician.id, full_name: technician.user.full_name },
      scheduled_start_at: toWorkshopIso(input.scheduled_start_at),
      scheduled_end_at: toWorkshopIso(scheduled_end_at),
    }
  } catch (error) {
    // The database refused the insert: something was booked that the checks
    // could not see. The transaction has already rolled back.
    const conflict = getBookingConflict(error)
    if (conflict === 'vehicle') {
      throw new AppError(
        'VEHICLE_ALREADY_BOOKED',
        409,
        'This vehicle already has an appointment at that time',
      )
    }
    if (conflict === 'resource') {
      throw new AppError(
        'SLOT_UNAVAILABLE',
        409,
        'No service bay or technician is available at that time',
      )
    }

    if (isAppointmentDatabaseUnavailable(error)) {
      throw new AppError(
        'DATABASE_UNAVAILABLE',
        503,
        'Database is temporarily unavailable',
      )
    }

    throw error
  }
}

async function runAppointmentTransaction<T>(
  change: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  try {
    return await getPrismaClient().$transaction(change)
  } catch (error) {
    if (isAppointmentDatabaseUnavailable(error)) {
      throw new AppError(
        'DATABASE_UNAVAILABLE',
        503,
        'Database is temporarily unavailable',
      )
    }
    throw error
  }
}

// Runs a technician's change to one of their appointments under the dealership
// lock, so the appointment and its resources cannot change in between.
async function withAssignedAppointment<T>(
  user_id: number,
  appointment_id: number,
  change: (
    tx: Prisma.TransactionClient,
    appointment: NonNullable<
      Awaited<ReturnType<typeof findAssignedAppointment>>
    >,
    technician_id: number,
  ) => Promise<T>,
): Promise<T> {
  return runAppointmentTransaction(async (tx) => {
    const technician = await findTechnicianByUserId(tx, user_id)
    if (!technician) {
      throw new AppError('FORBIDDEN', 403, 'You do not have access')
    }

    await lockDealership(tx, technician.dealership_id)
    const appointment = await findAssignedAppointment(
      tx,
      appointment_id,
      technician.id,
    )
    if (!appointment) {
      throw new AppError('APPOINTMENT_NOT_FOUND', 404, 'Appointment not found')
    }
    return change(tx, appointment, technician.id)
  })
}

export async function startAppointment(
  user_id: number,
  appointment_id: number,
) {
  const started_at = await withAssignedAppointment(
    user_id,
    appointment_id,
    async (tx, appointment, technician_id) => {
      const not_startable = (message: string) =>
        new AppError('APPOINTMENT_NOT_STARTABLE', 409, message)

      if (appointment.canceled_at || appointment.completed_at) {
        throw not_startable(
          'A canceled or completed appointment cannot be started',
        )
      }
      if (appointment.started_at) return appointment.started_at

      await lockVehicle(tx, appointment.vehicle_license_plate)
      // Read the clock after the locks: waiting for them takes time.
      const now = new Date()
      if (now < appointment.scheduled_start_at) {
        throw new AppError(
          'APPOINTMENT_TOO_EARLY',
          409,
          'The appointment cannot be started before its scheduled start',
        )
      }
      // The booked window is what was held for the customer. Half-open, like
      // every other range: the end itself is already too late.
      if (now >= appointment.scheduled_end_at) {
        throw new AppError(
          'APPOINTMENT_START_EXPIRED',
          409,
          'The appointment can no longer be started after its scheduled end',
        )
      }

      // An unfinished job is still occupying its resources and its vehicle,
      // even if its estimated finishing time used for booking has passed.
      if (
        await hasActiveResourceConflict(
          tx,
          technician_id,
          appointment.service_bay_id,
          appointment.vehicle_license_plate,
        )
      ) {
        throw new AppError(
          'APPOINTMENT_RESOURCES_BUSY',
          409,
          'The service bay, technician or vehicle is still on another appointment',
        )
      }

      if (
        !(await startAppointmentUnderLock(
          tx,
          appointment_id,
          technician_id,
          now,
        ))
      ) {
        throw not_startable(
          'The appointment state changed before it could be started',
        )
      }

      // A late start may run into bookings already made. That is accepted; the
      // warning lets the workshop rearrange them.
      const busy_until = getHeldUntil({ ...appointment, started_at: now }, now)
      const delayed_ids = await findDelayedAppointmentIds(
        tx,
        appointment_id,
        technician_id,
        appointment.service_bay_id,
        now,
        busy_until,
      )
      if (delayed_ids.length > 0) {
        console.warn(
          `Appointment ${appointment_id} started late and may delay appointments ${delayed_ids.join(', ')}`,
        )
      }
      return now
    },
  )

  return { id: appointment_id, started_at: toWorkshopIso(started_at) }
}

// Records the completion of a started appointment, or returns the time already
// recorded. The caller must hold the dealership lock.
async function completeUnderLock(
  tx: Prisma.TransactionClient,
  appointment_id: number,
  appointment: {
    started_at: Date | null
    completed_at: Date | null
    canceled_at: Date | null
  },
  technician_id: number,
): Promise<{ completed_at: Date; recorded_now: boolean }> {
  const not_completable = new AppError(
    'APPOINTMENT_NOT_COMPLETABLE',
    409,
    'Only a started appointment can be completed',
  )
  if (appointment.canceled_at) throw not_completable
  if (appointment.completed_at) {
    return { completed_at: appointment.completed_at, recorded_now: false }
  }
  if (!appointment.started_at) throw not_completable

  const now = new Date()
  if (
    !(await completeAppointmentUnderLock(
      tx,
      appointment_id,
      technician_id,
      now,
    ))
  ) {
    throw not_completable
  }
  return { completed_at: now, recorded_now: true }
}

export async function completeAppointment(
  user_id: number,
  appointment_id: number,
) {
  const { completed_at } = await withAssignedAppointment(
    user_id,
    appointment_id,
    (tx, appointment, technician_id) =>
      completeUnderLock(tx, appointment_id, appointment, technician_id),
  )

  return { id: appointment_id, completed_at: toWorkshopIso(completed_at) }
}

// For a job the assigned technician left open, which would otherwise keep its
// bay, technician and vehicle busy.
export async function completeAppointmentAsAdmin(
  user_id: number,
  appointment_id: number,
) {
  const { completed_at, recorded_now } = await runAppointmentTransaction(
    async (tx) => {
      // The roles in the token can be up to an hour old.
      if (!(await findAdminByUserId(tx, user_id))) {
        throw new AppError('FORBIDDEN', 403, 'You do not have access')
      }
      const not_found = new AppError(
        'APPOINTMENT_NOT_FOUND',
        404,
        'Appointment not found',
      )
      const target = await findAppointmentDealership(tx, appointment_id)
      if (!target) throw not_found

      await lockDealership(tx, target.dealership_id)
      const appointment = await findAppointmentState(tx, appointment_id)
      if (!appointment) throw not_found

      return completeUnderLock(
        tx,
        appointment_id,
        appointment,
        appointment.technician_id,
      )
    },
  )

  // Nothing in the database says who closed it, so leave a trace.
  if (recorded_now) {
    console.info(
      `Appointment ${appointment_id} was completed by admin user ${user_id}`,
    )
  }
  return { id: appointment_id, completed_at: toWorkshopIso(completed_at) }
}

// A customer can cancel for as long as the job could still be started.
export async function cancelAppointment(
  user_id: number,
  appointment_id: number,
) {
  const canceled_at = await runAppointmentTransaction(async (tx) => {
    // The roles in the token can be up to an hour old.
    const customer = await findCustomerByUserId(tx, user_id)
    if (!customer) {
      throw new AppError('FORBIDDEN', 403, 'You do not have access')
    }
    const not_found = new AppError(
      'APPOINTMENT_NOT_FOUND',
      404,
      'Appointment not found',
    )
    const target = await findOwnAppointmentDealership(
      tx,
      appointment_id,
      customer.id,
    )
    if (!target) throw not_found

    // The same lock as a start, so only one of the two can succeed.
    await lockDealership(tx, target.dealership_id)
    const appointment = await findCancellationState(tx, appointment_id)
    if (!appointment) throw not_found
    if (appointment.canceled_at) return appointment.canceled_at

    const not_cancelable = new AppError(
      'APPOINTMENT_NOT_CANCELABLE',
      409,
      'A started, completed or past appointment cannot be canceled',
    )
    // Read the clock after the lock: waiting for it takes time.
    const now = new Date()
    if (
      appointment.started_at ||
      appointment.completed_at ||
      now >= appointment.scheduled_end_at
    ) {
      throw not_cancelable
    }
    if (!(await cancelAppointmentUnderLock(tx, appointment_id, now))) {
      throw not_cancelable
    }
    return now
  })

  return { id: appointment_id, canceled_at: toWorkshopIso(canceled_at) }
}
