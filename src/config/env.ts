import dotenv from 'dotenv'

const nodeEnv = process.env.NODE_ENV
const envFile =
  nodeEnv === 'development' || nodeEnv === 'test' ? `.env.${nodeEnv}` : '.env'

const { error } = dotenv.config({ path: envFile, quiet: true })

if (error && (error as NodeJS.ErrnoException).code !== 'ENOENT') {
  throw error
}

function parsePort(value: string, name: string) {
  const port = Number(value)

  if (
    !/^\d+$/.test(value) ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  ) {
    throw new Error(`${name} must be an integer between 1 and 65535`)
  }

  return port
}

function resolveDatabaseUrl() {
  if (nodeEnv !== 'development' && nodeEnv !== 'test') {
    return process.env.DATABASE_URL
  }

  const { POSTGRES_USER, POSTGRES_PASSWORD, POSTGRES_PORT, POSTGRES_DB } =
    process.env

  if (
    [POSTGRES_USER, POSTGRES_PASSWORD, POSTGRES_PORT, POSTGRES_DB].every(
      (value) => value === undefined,
    )
  ) {
    return undefined
  }

  if (!POSTGRES_USER || !POSTGRES_PASSWORD || !POSTGRES_PORT || !POSTGRES_DB) {
    throw new Error(
      'Local PostgreSQL requires POSTGRES_USER, POSTGRES_PASSWORD, POSTGRES_PORT, and POSTGRES_DB',
    )
  }

  const databasePort = parsePort(POSTGRES_PORT, 'POSTGRES_PORT')
  const user = encodeURIComponent(POSTGRES_USER)
  const password = encodeURIComponent(POSTGRES_PASSWORD)
  const database = encodeURIComponent(POSTGRES_DB)

  return `postgresql://${user}:${password}@127.0.0.1:${databasePort}/${database}?schema=public`
}

function parseTimeZone(value: string, name: string) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value })
  } catch {
    throw new Error(`${name} must be a valid IANA time zone`)
  }

  return value
}

function parseHopCount(value: string, name: string) {
  if (!/^\d+$/.test(value)) {
    throw new Error(`${name} must be a non-negative integer`)
  }

  return Number(value)
}

export const env = {
  node_env: nodeEnv,
  port: parsePort(process.env.PORT ?? '3000', 'PORT'),
  database_url: resolveDatabaseUrl(),
  jwt_secret: process.env.JWT_SECRET,
  // Number of reverse proxies in front of the API. 0 ignores X-Forwarded-For.
  trust_proxy_hops: parseHopCount(
    process.env.TRUST_PROXY_HOPS || '0',
    'TRUST_PROXY_HOPS',
  ),
  workshop_time_zone: parseTimeZone(
    process.env.WORKSHOP_TIME_ZONE || 'Asia/Ho_Chi_Minh',
    'WORKSHOP_TIME_ZONE',
  ),
}
