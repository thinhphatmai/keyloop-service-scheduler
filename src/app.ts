import express from 'express'
import swaggerUi from 'swagger-ui-express'
import { env } from './config/env.js'
import swaggerDocument from './generated/swagger.json' with { type: 'json' }
import { failResponse } from './lib/utils/response.js'
import { errorHandler } from './middlewares/error.middleware.js'
import { requestLog } from './middlewares/request-log.middleware.js'
import { healthRouter } from './routes/health.route.js'
import { apiRouter } from './routes/index.js'

export const app = express()

// Decides which address request.ip, and so the rate limits, see.
app.set('trust proxy', env.trust_proxy_hops)

// Before the body parser, so that requests with invalid JSON are logged too.
app.use('/api', requestLog)
app.use(express.json())
app.use(healthRouter)
app.use('/api', apiRouter)

if (env.node_env !== 'production') {
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument))
}

app.use((_request, response) => {
  return failResponse(response, 'NOT_FOUND', 'Route not found', 404)
})
app.use(errorHandler)
