import type { FastifyInstance } from 'fastify'
import { barcodeParamsSchema } from '../../schemas/nutrition-schema.js'
import * as nutritionService from '../../services/nutrition-service.js'

export default async function getBarcodeRoute(fastify: FastifyInstance): Promise<void> {
  fastify.get<{ Params: { code: string } }>(
    '/barcode/:code',
    { preHandler: [fastify.authenticate] },
    async (req, reply) => {
      const { code } = barcodeParamsSchema.parse(req.params)
      const ingredient = await nutritionService.getBarcode(code)
      return reply.send({ data: ingredient, error: null })
    },
  )
}
