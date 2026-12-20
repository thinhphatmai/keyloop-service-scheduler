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
