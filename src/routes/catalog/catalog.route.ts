import { Router } from 'express'
import {
  getDealerships,
  getServiceTypes,
} from '../../controllers/catalog.controller.js'
import { createRateLimiter } from '../../middlewares/rate-limit.middleware.js'

export const catalogRouter = Router()

// One quota per client IP, shared by both endpoints. A booking screen needs two
// requests, so 45 a minute allows about 22 screen loads from one shared network.
// This is an assumption to revisit with real traffic data.
const catalogRateLimit = createRateLimiter(45, 60 * 1000)

catalogRouter.get(
  '/dealerships',
  catalogRateLimit,
  getDealerships,
  /* #swagger.tags = ['Catalog']
     #swagger.summary = 'List dealerships by ascending ID'
     #swagger.security = []
     #swagger.responses[200] = {
       description: 'Dealership list, which can be empty',
       content: {
         'application/json': {
           schema: {
             type: 'object',
             required: ['success', 'data'],
             properties: {
               success: { type: 'boolean', enum: [true] },
               data: {
                 type: 'array',
                 items: {
                   type: 'object',
                   required: ['id', 'name', 'address', 'zone'],
                   properties: {
                     id: { type: 'integer' },
                     name: { type: 'string' },
                     address: { type: 'string' },
                     zone: {
                       type: 'object',
                       required: ['id', 'name'],
                       properties: {
                         id: { type: 'integer' },
                         name: { type: 'string' }
                       }
                     }
                   }
                 }
               }
             }
           }
         }
       }
     }
     #swagger.responses[429] = { description: 'Too many requests (TOO_MANY_REQUESTS); see the Retry-After header' }
     #swagger.responses[500] = { description: 'An unexpected server error occurred' }
     #swagger.responses[503] = { description: 'Database is not configured or is temporarily unavailable (DATABASE_UNAVAILABLE)' }
  */
)

catalogRouter.get(
  '/service-types',
  catalogRateLimit,
  getServiceTypes,
  /* #swagger.tags = ['Catalog']
     #swagger.summary = 'List service types by ascending ID'
     #swagger.security = []
     #swagger.responses[200] = {
       description: 'Service type list, which can be empty',
       content: {
         'application/json': {
           schema: {
             type: 'object',
             required: ['success', 'data'],
             properties: {
               success: { type: 'boolean', enum: [true] },
               data: {
                 type: 'array',
                 items: {
                   type: 'object',
                   required: ['id', 'name', 'duration_minutes'],
                   properties: {
                     id: { type: 'integer' },
                     name: { type: 'string' },
                     duration_minutes: { type: 'integer' }
                   }
                 }
               }
             }
           }
         }
       }
     }
     #swagger.responses[429] = { description: 'Too many requests (TOO_MANY_REQUESTS); see the Retry-After header' }
     #swagger.responses[500] = { description: 'An unexpected server error occurred' }
     #swagger.responses[503] = { description: 'Database is not configured or is temporarily unavailable (DATABASE_UNAVAILABLE)' }
  */
)
