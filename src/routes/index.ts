import { Router } from 'express'
import { authRouter } from './auth/auth.route.js'

export const apiRouter = Router()

apiRouter.use('/auth', authRouter)
