import dotenv from 'dotenv'

const nodeEnv = process.env.NODE_ENV
const envFile = nodeEnv === 'development' || nodeEnv === 'test'
  ? `.env.${nodeEnv}`
  : '.env'

const { error } = dotenv.config({ path: envFile, quiet: true })

if (error && (error as NodeJS.ErrnoException).code !== 'ENOENT') {
  throw error
}

const portValue = process.env.PORT ?? '3000'
const port = Number(portValue)

if (!/^\d+$/.test(portValue) || !Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535')
}

export const env = { nodeEnv, port }
