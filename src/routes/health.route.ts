import { Router } from 'express'
import { successResponse } from '../lib/utils/response.js'
import { toWorkshopIso } from '../lib/utils/workshop-time.js'

export const healthRouter = Router()

healthRouter.get('/health', (_request, response) => {
  /* #swagger.tags = ['Health']
     #swagger.summary = 'Check whether the API is running'
     #swagger.responses[200] = {
       description: 'The API is running',
       content: {
         'application/json': {
           schema: {
             type: 'object',
             required: ['success', 'data'],
             properties: {
               success: { type: 'boolean', enum: [true] },
               data: {
                 type: 'object',
                 required: ['status', 'timestamp'],
                 properties: {
                   status: { type: 'string', enum: ['ok'] },
                   timestamp: { type: 'string', format: 'date-time' }
                 }
               },
               message: { type: 'string' }
             }
           },
           example: {
             success: true,
             data: { status: 'ok', timestamp: '2026-12-19T07:00:00+07:00' },
             message: 'API is running'
           }
         }
       }
     }
  */
  return successResponse(
    response,
    {
      status: 'ok',
      timestamp: toWorkshopIso(new Date()),
    },
    'API is running',
  )
})
