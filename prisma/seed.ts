// Local development data with fictional accounts.
import { env } from '../src/config/env.js'
import { getPrismaClient } from '../src/infra/prisma.js'
import { hashPassword } from '../src/lib/utils/password.js'

// The password of every sample account. Set it in .env.development.
const SEED_PASSWORD = process.env.SEED_PASSWORD ?? ''

const zone_name = 'District 1'

// Fictional addresses.
const dealerships = [
  { name: 'Ben Thanh Service Center', address: '12 Sample Street, District 1' },
  { name: 'Da Kao Service Center', address: '34 Sample Street, District 1' },
  { name: 'Tan Dinh Service Center', address: '56 Sample Street, District 1' },
]

const admin_phone = '0900000001'
const customer_phones = ['0900000011', '0900000012']

const service_bays = [
  { dealership: 'Ben Thanh Service Center', code: 'BAY-BT-01' },
  { dealership: 'Ben Thanh Service Center', code: 'BAY-BT-02' },
  { dealership: 'Da Kao Service Center', code: 'BAY-DK-01' },
  { dealership: 'Tan Dinh Service Center', code: 'BAY-TD-01' },
]

const technicians = [
  {
    phone_number: '0900000021',
    dealership: 'Ben Thanh Service Center',
    level: 'senior',
    services: ['Quick Inspection', 'Oil Change', 'Brake Inspection'],
  },
  {
    phone_number: '0900000022',
    dealership: 'Ben Thanh Service Center',
    level: 'mid',
    services: ['Oil Change', 'Brake Inspection'],
  },
  {
    phone_number: '0900000023',
    dealership: 'Ben Thanh Service Center',
    level: 'junior',
    services: ['Quick Inspection'],
  },
  {
    phone_number: '0900000024',
    dealership: 'Da Kao Service Center',
    level: 'mid',
    services: ['Quick Inspection', 'Oil Change'],
  },
] as const

const service_types = [
  { name: 'Quick Inspection', duration_minutes: 20 },
  { name: 'Oil Change', duration_minutes: 30 },
  { name: 'Brake Inspection', duration_minutes: 40 },
]

const users = [
  { full_name: 'Chain Admin', phone_number: '0900000001' },
  { full_name: 'Customer One', phone_number: '0900000011' },
  { full_name: 'Customer Two', phone_number: '0900000012' },
  { full_name: 'Technician One', phone_number: '0900000021' },
  { full_name: 'Technician Two', phone_number: '0900000022' },
  { full_name: 'Technician Three', phone_number: '0900000023' },
  { full_name: 'Technician Four', phone_number: '0900000024' },
]

function assertDevDatabase() {
  if (env.node_env !== 'development' || !env.database_url) {
    throw new Error('Seed requires NODE_ENV=development and .env.development')
  }

  const url = new URL(env.database_url)
  if (url.hostname !== '127.0.0.1' || url.pathname !== '/keyloop_dev') {
    throw new Error('Seed only runs against local keyloop_dev')
  }
}

async function main() {
  assertDevDatabase()
  // The login endpoint rejects passwords longer than 16 characters.
  if (SEED_PASSWORD.length < 8 || SEED_PASSWORD.length > 16) {
    throw new Error(
      'Set SEED_PASSWORD (8 to 16 characters) in .env.development',
    )
  }

  const prisma = getPrismaClient()
  try {
    await prisma.$transaction(
      async (transaction) => {
        const zone = await transaction.zone.upsert({
          where: { name: zone_name },
          create: { name: zone_name },
          update: {},
        })
        console.log(`zone ${zone.id}: ${zone.name}`)

        const service_type_ids = new Map<string, number>()
        // The unique index on service names is an expression, so upsert can't use it.
        for (const service_type of service_types) {
          const existing = await transaction.serviceType.findFirst({
            where: {
              name: { equals: service_type.name, mode: 'insensitive' },
            },
          })
          const saved = existing
            ? await transaction.serviceType.update({
                where: { id: existing.id },
                data: service_type,
              })
            : await transaction.serviceType.create({ data: service_type })
          console.log(
            `service_type ${saved.id}: ${saved.name} (${saved.duration_minutes} min)`,
          )
          service_type_ids.set(service_type.name, saved.id)
        }

        const user_ids = new Map<string, number>()
        for (const user of users) {
          const password_hash = await hashPassword(SEED_PASSWORD)
          const saved = await transaction.user.upsert({
            where: { phone_number: user.phone_number },
            create: { ...user, password_hash },
            update: { full_name: user.full_name, password_hash },
            select: { id: true, full_name: true, phone_number: true },
          })
          console.log(
            `user ${saved.id}: ${saved.full_name} (${saved.phone_number})`,
          )
          user_ids.set(saved.phone_number, saved.id)
        }

        const dealership_ids = new Map<string, number>()
        // Dealership names aren't unique in the database, so match within the zone.
        for (const dealership of dealerships) {
          const saved =
            (await transaction.dealership.findFirst({
              where: { name: dealership.name, zone_id: zone.id },
            })) ??
            (await transaction.dealership.create({
              data: { ...dealership, zone_id: zone.id },
            }))
          console.log(`dealership ${saved.id}: ${saved.name}`)
          dealership_ids.set(saved.name, saved.id)
        }

        const admin_user_id = user_ids.get(admin_phone)!
        const admin = await transaction.admin.upsert({
          where: { user_id: admin_user_id },
          create: { user_id: admin_user_id },
          update: {},
        })
        console.log(`admin ${admin.id}: user ${admin.user_id}`)

        for (const phone_number of customer_phones) {
          const user_id = user_ids.get(phone_number)!
          const customer = await transaction.customer.upsert({
            where: { user_id },
            create: { user_id },
            update: {},
          })
          console.log(`customer ${customer.id}: user ${customer.user_id}`)
        }

        for (const { dealership, code } of service_bays) {
          const dealership_id = dealership_ids.get(dealership)!
          const saved = await transaction.serviceBay.upsert({
            where: { dealership_id_code: { dealership_id, code } },
            create: { dealership_id, code },
            update: {},
          })
          console.log(`service_bay ${saved.id}: ${saved.code}`)
        }

        for (const technician of technicians) {
          const user_id = user_ids.get(technician.phone_number)!
          const data = {
            dealership_id: dealership_ids.get(technician.dealership)!,
            level: technician.level,
          }
          const saved = await transaction.technician.upsert({
            where: { user_id },
            create: { user_id, ...data },
            update: data,
          })
          console.log(`technician ${saved.id}: ${saved.level}`)

          for (const service of technician.services) {
            const key = {
              technician_id: saved.id,
              service_type_id: service_type_ids.get(service)!,
            }
            await transaction.technicianServiceType.upsert({
              where: { technician_id_service_type_id: key },
              create: key,
              update: {},
            })
            console.log(`technician ${saved.id} can do: ${service}`)
          }
        }
      },
      { timeout: 30_000 },
    )
  } finally {
    await prisma.$disconnect()
  }
}

await main()
