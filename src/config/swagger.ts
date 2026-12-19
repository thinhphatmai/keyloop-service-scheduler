import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import swaggerAutogen from 'swagger-autogen'

const specPath = fileURLToPath(
  new URL('../generated/swagger.json', import.meta.url),
)
const appPath = fileURLToPath(new URL('../app.ts', import.meta.url))

mkdirSync(dirname(specPath), { recursive: true })

const generateSwagger = swaggerAutogen({ openapi: '3.0.0', autoHeaders: false })
const result = await generateSwagger(specPath, [appPath], {
  info: {
    title: 'Unified Service Scheduler API',
    version: '1.0.0',
  },
  servers: [{ url: '/' }],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
  },
})

if (!result || !result.success) {
  throw new Error('Swagger generation failed')
}
