import type { Request, Response } from 'express'
import { successResponse } from '../lib/utils/response.js'
import {
  listDealerships,
  listServiceTypes,
} from '../services/catalog.service.js'

export async function getDealerships(_request: Request, response: Response) {
  return successResponse(response, await listDealerships())
}

export async function getServiceTypes(_request: Request, response: Response) {
  return successResponse(response, await listServiceTypes())
}
