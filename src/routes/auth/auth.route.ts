import { Router } from 'express'
import {
  getCurrentUser,
  login,
  register,
} from '../../controllers/auth.controller.js'
import { LoginSchema, RegistrationSchema } from '../../lib/types/auth.type.js'
import { requireAuth } from '../../middlewares/auth.middleware.js'
import { validateDto } from '../../middlewares/validate.middleware.js'
import { createRateLimiter } from '../../middlewares/rate-limit.middleware.js'

export const authRouter = Router()

// People register once. 10 per 15 minutes leaves room for retries and for a
// shared network. This is an assumption to revisit with real traffic data.
const registerRateLimit = createRateLimiter(10, 15 * 60 * 1000)

authRouter.post(
  '/register',
  validateDto(RegistrationSchema),
  // After validation, so that only well-formed requests use up the limit.
  registerRateLimit,
  register,
  /* #swagger.tags = ['Auth']
     #swagger.summary = 'Register a customer account'
     #swagger.requestBody = {
       required: true,
       content: {
         'application/json': {
           schema: {
             type: 'object',
             required: ['full_name', 'phone_number', 'password', 'confirm_password'],
             additionalProperties: false,
             properties: {
               full_name: { type: 'string', description: '1 to 64 characters after trimming' },
               phone_number: { type: 'string', pattern: '^[0-9]{8,14}$' },
               password: { type: 'string', format: 'password', minLength: 8, maxLength: 16 },
               confirm_password: { type: 'string', format: 'password', description: 'Must match password exactly' }
             }
           }
         }
       }
     }
     #swagger.responses[201] = {
       description: 'Customer account created',
       content: {
         'application/json': {
           schema: {
             type: 'object',
             required: ['success', 'data'],
             properties: {
               success: { type: 'boolean', enum: [true] },
               data: {
                 type: 'object',
                 required: ['user_id', 'customer_id', 'full_name', 'phone_number'],
                 properties: {
                   user_id: { type: 'integer' },
                   customer_id: { type: 'integer' },
                   full_name: { type: 'string' },
                   phone_number: { type: 'string' }
                 }
               }
             }
           }
         }
       }
     }
     #swagger.responses[400] = {
       description: 'Invalid registration DTO (VALIDATION_DTO_FAILED) or malformed JSON'
     }
     #swagger.responses[429] = { description: 'Too many registration requests (TOO_MANY_REQUESTS); see the Retry-After header' }
     #swagger.responses[409] = { description: 'Registration conflicts with an existing account' }
     #swagger.responses[500] = { description: 'An unexpected server error occurred' }
     #swagger.responses[503] = { description: 'Database is not configured or is temporarily unavailable' }
  */
)

authRouter.post(
  '/login',
  validateDto(LoginSchema),
  login,
  /* #swagger.tags = ['Auth']
     #swagger.summary = 'Log in with a phone number and password'
     #swagger.requestBody = {
       required: true,
       content: {
         'application/json': {
           schema: {
             type: 'object',
             required: ['phone_number', 'password'],
             additionalProperties: false,
             properties: {
               phone_number: { type: 'string', pattern: '^[0-9]{8,14}$' },
               password: { type: 'string', format: 'password', minLength: 1, maxLength: 16 }
             }
           }
         }
       }
     }
     #swagger.responses[200] = {
       description: 'Logged in',
       content: {
         'application/json': {
           schema: {
             type: 'object',
             required: ['success', 'data'],
             properties: {
               success: { type: 'boolean', enum: [true] },
               data: {
                 type: 'object',
                 required: ['access_token', 'token_type', 'expires_in', 'user'],
                 properties: {
                   access_token: { type: 'string', description: 'JWT' },
                   token_type: { type: 'string', enum: ['Bearer'] },
                   expires_in: { type: 'integer', description: 'Lifetime in seconds', example: 3600 },
                   user: {
                     type: 'object',
                     required: ['user_id', 'full_name', 'phone_number', 'roles'],
                     properties: {
                       user_id: { type: 'integer' },
                       full_name: { type: 'string' },
                       phone_number: { type: 'string' },
                       roles: { type: 'array', items: { type: 'string', enum: ['customer', 'admin', 'technician'] } }
                     }
                   }
                 }
               }
             }
           }
         }
       }
     }
     #swagger.responses[400] = {
       description: 'Invalid login DTO (VALIDATION_DTO_FAILED) or malformed JSON'
     }
     #swagger.responses[401] = { description: 'Wrong phone number or password (INVALID_CREDENTIALS)' }
     #swagger.responses[429] = { description: 'Too many login attempts (TOO_MANY_ATTEMPTS); see the Retry-After header' }
     #swagger.responses[500] = { description: 'An unexpected server error occurred' }
     #swagger.responses[503] = { description: 'Database or authentication is unavailable' }
  */
)

authRouter.get(
  '/me',
  requireAuth,
  getCurrentUser,
  /* #swagger.tags = ['Auth']
     #swagger.summary = 'Get the identity carried by the access token'
     #swagger.security = [{ "bearerAuth": [] }]
     #swagger.responses[200] = {
       description: 'The authenticated user',
       content: {
         'application/json': {
           schema: {
             type: 'object',
             required: ['success', 'data'],
             properties: {
               success: { type: 'boolean', enum: [true] },
               data: {
                 type: 'object',
                 required: ['user_id', 'roles'],
                 properties: {
                   user_id: { type: 'integer' },
                   roles: { type: 'array', items: { type: 'string', enum: ['customer', 'admin', 'technician'] } }
                 }
               }
             }
           }
         }
       }
     }
     #swagger.responses[401] = { description: 'Missing, invalid or expired token (UNAUTHORIZED)' }
     #swagger.responses[503] = { description: 'Authentication is not configured' }
  */
)
