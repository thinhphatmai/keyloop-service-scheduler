import { getPrismaClient } from '../infra/prisma.js'

export function findDealerships() {
  return getPrismaClient().dealership.findMany({
    orderBy: { id: 'asc' },
    select: {
      id: true,
      name: true,
      address: true,
      zone: { select: { id: true, name: true } },
    },
  })
}

export function findServiceTypes() {
  return getPrismaClient().serviceType.findMany({
    orderBy: { id: 'asc' },
    select: { id: true, name: true, duration_minutes: true },
  })
}

export function findDealershipById(id: number) {
  return getPrismaClient().dealership.findUnique({
    where: { id },
    select: { id: true, name: true },
  })
}

export function findServiceTypeById(id: number) {
  return getPrismaClient().serviceType.findUnique({
    where: { id },
    select: { id: true, name: true, duration_minutes: true },
  })
}
