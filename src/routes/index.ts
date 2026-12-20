import { Router } from 'express'
import { appointmentRouter } from './appointments/appointment.route.js'
import { authRouter } from './auth/auth.route.js'
import { catalogRouter } from './catalog/catalog.route.js'

export const apiRouter = Router()

apiRouter.use(appointmentRouter)
apiRouter.use('/auth', authRouter)
apiRouter.use(catalogRouter)
