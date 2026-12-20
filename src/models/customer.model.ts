import { getPrismaClient } from '../infra/prisma.js'

// Appointments reference customers.id, which differs from the users.id in the
// token. Returns null when the user is not a customer.
export async function findCustomerId(user_id: number): Promise<number | null> {
  const customer = await getPrismaClient().customer.findUnique({
    where: { user_id },
    select: { id: true },
  })

  return customer?.id ?? null
}
