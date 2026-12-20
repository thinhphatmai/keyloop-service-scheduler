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
  vehicle_license_plate: string,
  scheduled_start_at: Date,
  scheduled_end_at: Date,
): Promise<boolean> {
  const appointment = await getPrismaClient().appointment.findFirst({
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
