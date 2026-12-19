import { randomBytes, randomInt } from 'node:crypto'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { app } from '../../../src/app.js'
import { env } from '../../../src/config/env.js'
import { getPrismaClient } from '../../../src/infra/prisma.js'

type Database = ReturnType<typeof getPrismaClient>

interface RegistrationFixture {
  full_name: string
  phone_number: string
  password: string
  confirm_password: string
}

export async function startRegistrationTestServer() {
  if (env.node_env !== 'test' || !env.database_url) {
    throw new Error(
      'Registration integration tests require the test environment',
    )
  }

  const url = new URL(env.database_url)
  if (url.hostname !== '127.0.0.1' || url.pathname !== '/keyloop_test') {
    throw new Error('Registration integration tests require local keyloop_test')
  }

  const prisma = getPrismaClient()
  try {
    const [connection] = await prisma.$queryRaw<
      Array<{ database_name: string; schema_name: string }>
    >`SELECT current_database() AS database_name, current_schema() AS schema_name`
    if (
      connection?.database_name !== 'keyloop_test' ||
      connection.schema_name !== 'public'
    ) {
      throw new Error(
        'Registration integration tests require keyloop_test.public',
      )
    }

    const server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const { port } = server.address() as AddressInfo

    return {
      prisma,
      register(body: RegistrationFixture) {
        return fetch(`http://127.0.0.1:${port}/api/auth/register`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(5_000),
        })
      },
      login(body: { phone_number: string; password: string }) {
        return fetch(`http://127.0.0.1:${port}/api/auth/login`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(5_000),
        })
      },
      me(authorization?: string) {
        return fetch(`http://127.0.0.1:${port}/api/auth/me`, {
          headers: authorization ? { authorization } : {},
          signal: AbortSignal.timeout(5_000),
        })
      },
      async close() {
        try {
          await new Promise<void>((resolve, reject) => {
            server.close((error) => (error ? reject(error) : resolve()))
          })
        } finally {
          await prisma.$disconnect()
        }
      },
    }
  } catch (error) {
    await prisma.$disconnect()
    throw error
  }
}

export async function withRegistrationFixture(
  prisma: Database,
  run: (fixture: RegistrationFixture) => Promise<void>,
) {
  const phone_number = `09${String(randomInt(1_000_000_000_000)).padStart(12, '0')}`
  const full_name = `Registration test ${randomBytes(6).toString('hex')}`
  const password = 'demo passphrase'
  const existing = await prisma.user.findUnique({
    where: { phone_number },
    select: { id: true },
  })
  if (existing) {
    throw new Error('Generated registration fixture phone is already in use')
  }

  try {
    await run({ full_name, phone_number, password, confirm_password: password })
  } finally {
    await prisma.$transaction(async (transaction) => {
      const user = await transaction.user.findFirst({
        where: { phone_number, full_name },
        select: { id: true },
      })
      if (!user) return

      await transaction.customer.deleteMany({ where: { user_id: user.id } })
      await transaction.user.delete({ where: { id: user.id } })
    })
  }
}

export async function withRejectedCustomerInsert(
  prisma: Database,
  phone_number: string,
  run: () => Promise<void>,
) {
  if (!/^[0-9]{14}$/.test(phone_number)) {
    throw new Error('Expected a generated registration fixture phone')
  }

  // Only generated identifier names and the validated fixture phone enter the DDL.
  const name = `register_test_${randomBytes(8).toString('hex')}`
  await prisma.$transaction([
    prisma.$executeRawUnsafe(`
      CREATE FUNCTION public."${name}"() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM public.users
          WHERE id = NEW.user_id AND phone_number = TG_ARGV[0]
        ) THEN
          RAISE EXCEPTION 'Registration test rejected the customer insert';
        END IF;
        RETURN NEW;
      END;
      $$;
    `),
    prisma.$executeRawUnsafe(`
      CREATE TRIGGER "${name}" BEFORE INSERT ON public.customers
      FOR EACH ROW EXECUTE FUNCTION public."${name}"('${phone_number}')
    `),
  ])

  try {
    await run()
  } finally {
    await prisma.$transaction([
      prisma.$executeRawUnsafe(
        `DROP TRIGGER IF EXISTS "${name}" ON public.customers`,
      ),
      prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS public."${name}"()`),
    ])
  }
}
