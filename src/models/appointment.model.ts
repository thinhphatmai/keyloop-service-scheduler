import { Prisma } from '../infra/prisma-client/client.js'
import { getPrismaClient } from '../infra/prisma.js'

// These two answer whether the dealership can ever do the job. Whether someone
// is free at a given time is a separate question.
export async function hasServiceBay(dealership_id: number): Promise<boolean> {
  const bay = await getPrismaClient().serviceBay.findFirst({
    where: { dealership_id },
    select: { id: true },
  })

  return bay !== null
}

export async function hasQualifiedTechnician(
  dealership_id: number,
  service_type_id: number,
): Promise<boolean> {
  const technician = await getPrismaClient().technician.findFirst({
    where: { dealership_id, service_types: { some: { service_type_id } } },
    select: { id: true },
  })

  return technician !== null
}

// Any dealership counts: one vehicle cannot be in two places. The conditions
// mirror the appointments_vehicle_no_overlap constraint.
export async function hasVehicleConflict(
  tx: Prisma.TransactionClient,
  vehicle_license_plate: string,
  scheduled_start_at: Date,
  scheduled_end_at: Date,
): Promise<boolean> {
  const appointment = await tx.appointment.findFirst({
    where: {
      vehicle_license_plate,
      canceled_at: null,
      // Half-open ranges: back-to-back appointments don't overlap.
      scheduled_start_at: { lt: scheduled_end_at },
      scheduled_end_at: { gt: scheduled_start_at },
      // Completing early releases the vehicle.
      OR: [
        { completed_at: null },
        { completed_at: { gt: scheduled_start_at } },
      ],
    },
    select: { id: true },
  })

  return appointment !== null
}

// The appointments that might keep a bay or technician busy in [start, end).
// This only narrows the rows down; the service decides which ones really do.
function possiblyBlocking(start: Date, end: Date) {
  return {
    where: {
      canceled_at: null,
      scheduled_start_at: { lt: end },
      OR: [
        { scheduled_end_at: { gt: start } },
        // Started and not completed: it may be running past its end.
        { started_at: { not: null }, completed_at: null },
      ],
    },
    select: {
      scheduled_start_at: true,
      scheduled_end_at: true,
      started_at: true,
      completed_at: true,
    },
  }
}

export function findBays(
  tx: Prisma.TransactionClient,
  dealership_id: number,
  start: Date,
  end: Date,
) {
  return tx.serviceBay.findMany({
    where: { dealership_id },
    select: {
      id: true,
      code: true,
      appointments: possiblyBlocking(start, end),
    },
  })
}

// Technicians at the dealership who can perform the service, free or not.
export function findQualifiedTechnicians(
  tx: Prisma.TransactionClient,
  dealership_id: number,
  service_type_id: number,
  start: Date,
  end: Date,
) {
  return tx.technician.findMany({
    where: { dealership_id, service_types: { some: { service_type_id } } },
    select: {
      id: true,
      // The booking response shows who was assigned.
      user: { select: { full_name: true } },
      appointments: possiblyBlocking(start, end),
    },
  })
}

// Takes the write lock for one dealership until the transaction ends. Bookings
// there wait their turn, so what they read is still true when they insert.
export async function lockDealership(
  tx: Prisma.TransactionClient,
  dealership_id: number,
): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${dealership_id})`
}

export interface NewAppointment {
  customer_id: number
  vehicle_license_plate: string
  service_type_id: number
  dealership_id: number
  service_bay_id: number
  technician_id: number
  scheduled_start_at: Date
  scheduled_end_at: Date
}

// The caller must hold the dealership lock, or two bookings can take the same
// resources. Returns null when the technician no longer performs the service.
export async function createAppointmentUnderLock(
  tx: Prisma.TransactionClient,
  data: NewAppointment,
): Promise<{ id: number } | null> {
  const skill = await tx.technicianServiceType.findUnique({
    where: {
      technician_id_service_type_id: {
        technician_id: data.technician_id,
        service_type_id: data.service_type_id,
      },
    },
    select: { technician_id: true },
  })
  if (!skill) return null

  return tx.appointment.create({ data, select: { id: true } })
}

export function findTechnicianByUserId(
  tx: Prisma.TransactionClient,
  user_id: number,
) {
  return tx.technician.findUnique({
    where: { user_id },
    select: { id: true, dealership_id: true },
  })
}

export function findAdminByUserId(
  tx: Prisma.TransactionClient,
  user_id: number,
) {
  return tx.admin.findUnique({ where: { user_id }, select: { id: true } })
}

// An appointment never changes dealership, so this is safe to read before the
// lock that it names.
export function findAppointmentDealership(
  tx: Prisma.TransactionClient,
  appointment_id: number,
) {
  return tx.appointment.findUnique({
    where: { id: appointment_id },
    select: { dealership_id: true },
  })
}

export function findAppointmentState(
  tx: Prisma.TransactionClient,
  appointment_id: number,
) {
  return tx.appointment.findUnique({
    where: { id: appointment_id },
    select: {
      technician_id: true,
      started_at: true,
      completed_at: true,
      canceled_at: true,
    },
  })
}

export function findCustomerByUserId(
  tx: Prisma.TransactionClient,
  user_id: number,
) {
  return tx.customer.findUnique({ where: { user_id }, select: { id: true } })
}

// Someone else's appointment reads the same as one that does not exist. The
// dealership never changes, so it is safe to read before the lock it names.
export function findOwnAppointmentDealership(
  tx: Prisma.TransactionClient,
  appointment_id: number,
  customer_id: number,
) {
  return tx.appointment.findUnique({
    where: { id: appointment_id, customer_id },
    select: { dealership_id: true },
  })
}

export function findCancellationState(
  tx: Prisma.TransactionClient,
  appointment_id: number,
) {
  return tx.appointment.findUnique({
    where: { id: appointment_id },
    select: {
      scheduled_end_at: true,
      started_at: true,
      completed_at: true,
      canceled_at: true,
    },
  })
}

// The caller must hold the dealership lock.
export async function cancelAppointmentUnderLock(
  tx: Prisma.TransactionClient,
  appointment_id: number,
  canceled_at: Date,
): Promise<boolean> {
  const { count } = await tx.appointment.updateMany({
    where: {
      id: appointment_id,
      started_at: null,
      completed_at: null,
      canceled_at: null,
    },
    data: { canceled_at },
  })
  return count === 1
}

export function findAssignedAppointment(
  tx: Prisma.TransactionClient,
  appointment_id: number,
  technician_id: number,
) {
  return tx.appointment.findUnique({
    where: { id: appointment_id, technician_id },
    select: {
      service_bay_id: true,
      vehicle_license_plate: true,
      scheduled_start_at: true,
      scheduled_end_at: true,
      started_at: true,
      completed_at: true,
      canceled_at: true,
    },
  })
}

// A vehicle can have appointments at several dealerships, so the dealership lock
// alone cannot serialize their starts. Take it after the dealership lock. The
// two-key form never collides with the dealership locks.
export async function lockVehicle(
  tx: Prisma.TransactionClient,
  vehicle_license_plate: string,
): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(1, hashtext(${vehicle_license_plate}))`
}

export async function hasActiveResourceConflict(
  tx: Prisma.TransactionClient,
  technician_id: number,
  service_bay_id: number,
  vehicle_license_plate: string,
): Promise<boolean> {
  const appointment = await tx.appointment.findFirst({
    where: {
      started_at: { not: null },
      completed_at: null,
      canceled_at: null,
      OR: [{ technician_id }, { service_bay_id }, { vehicle_license_plate }],
    },
    select: { id: true },
  })
  return appointment !== null
}

// Booked appointments that have not started, still have time left and begin
// before busy_until, on the same technician or service bay.
export async function findDelayedAppointmentIds(
  tx: Prisma.TransactionClient,
  appointment_id: number,
  technician_id: number,
  service_bay_id: number,
  now: Date,
  busy_until: Date,
): Promise<number[]> {
  const appointments = await tx.appointment.findMany({
    where: {
      id: { not: appointment_id },
      started_at: null,
      completed_at: null,
      canceled_at: null,
      scheduled_start_at: { lt: busy_until },
      scheduled_end_at: { gt: now },
      OR: [{ technician_id }, { service_bay_id }],
    },
    select: { id: true },
    orderBy: { scheduled_start_at: 'asc' },
  })
  return appointments.map(({ id }) => id)
}

// The dealership lock serializes starts for different appointments sharing a
// resource. The update also checks the current state of this appointment.
export async function startAppointmentUnderLock(
  tx: Prisma.TransactionClient,
  appointment_id: number,
  technician_id: number,
  started_at: Date,
): Promise<boolean> {
  const { count } = await tx.appointment.updateMany({
    where: {
      id: appointment_id,
      technician_id,
      started_at: null,
      completed_at: null,
      canceled_at: null,
    },
    data: { started_at },
  })
  return count === 1
}

// The caller must hold the dealership lock.
export async function completeAppointmentUnderLock(
  tx: Prisma.TransactionClient,
  appointment_id: number,
  technician_id: number,
  completed_at: Date,
): Promise<boolean> {
  const { count } = await tx.appointment.updateMany({
    where: {
      id: appointment_id,
      technician_id,
      started_at: { not: null },
      completed_at: null,
      canceled_at: null,
    },
    data: { completed_at },
  })
  return count === 1
}

// Names what an insert collided with, or null when the error is something else.
// The pg driver adapter only puts the constraint name in the message.
export function getBookingConflict(
  error: unknown,
): 'vehicle' | 'resource' | null {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return null

  const cause = (
    error.meta?.driverAdapterError as
      | { cause?: { originalCode?: string; originalMessage?: string } }
      | undefined
  )?.cause

  // Bays and technicians are serialized by the dealership lock, so a deadlock
  // can only come from one vehicle being booked at two dealerships at once.
  if (cause?.originalCode === '40P01') return 'vehicle'
  if (cause?.originalCode !== '23P01') return null

  return cause.originalMessage?.includes('appointments_vehicle_no_overlap')
    ? 'vehicle'
    : 'resource'
}
