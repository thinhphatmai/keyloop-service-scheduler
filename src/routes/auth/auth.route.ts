import { Router } from 'express'
import { register } from '../../controllers/auth.controller.js'
import { RegistrationSchema } from '../../lib/types/auth.type.js'
import { validateDto } from '../../middlewares/validate.middleware.js'

export const authRouter = Router()

authRouter.post(
  '/register',
  validateDto(RegistrationSchema),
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
     #swagger.responses[409] = { description: 'Registration conflicts with an existing account' }
     #swagger.responses[500] = { description: 'An unexpected server error occurred' }
     #swagger.responses[503] = { description: 'Database is not configured or is temporarily unavailable' }
  */
)
