import { Prisma } from '../infra/prisma-client/client.js'
import { getPrismaClient } from '../infra/prisma.js'

export async function isPhoneRegistered(
  phone_number: string,
): Promise<boolean> {
  const user = await getPrismaClient().user.findUnique({
    where: { phone_number },
    select: { id: true },
  })

  return user !== null
}

export async function createCustomerAccount(
  user: Pick<
    Prisma.UserCreateInput,
    'full_name' | 'phone_number' | 'password_hash'
  >,
) {
  try {
    return await getPrismaClient().customer.create({
      data: { user: { create: user } },
      select: {
        id: true,
        user: { select: { id: true, full_name: true, phone_number: true } },
      },
    })
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      const driverError = error.meta?.driverAdapterError as
        | { cause?: { constraint?: { index?: string; fields?: string[] } } }
        | undefined
      const constraint = driverError?.cause?.constraint
      if (
        constraint?.index === 'users_phone_number_key' ||
        constraint?.fields?.includes('phone_number')
      ) {
        return null
      }
    }

    throw error
  }
}
