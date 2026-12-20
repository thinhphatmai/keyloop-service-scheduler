import { Router } from 'express'
import { authRouter } from './auth/auth.route.js'
import { catalogRouter } from './catalog/catalog.route.js'

export const apiRouter = Router()

apiRouter.use('/auth', authRouter)
apiRouter.use(catalogRouter)
