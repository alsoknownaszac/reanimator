/**
 * GET /v1/analyses/:id/download - Download generated package
 */
import type { FastifyInstance } from 'fastify';
import { store } from '../../adapters/store/memory-store.js';
import { AppError } from '../schemas/errors.js';

export async function downloadRoutes(app: FastifyInstance) {
  app.get(
    '/analyses/:id/download',
    {
      schema: {
        description: 'Download generated package',
        tags: ['analyses'],
        params: {
          type: 'object',
          properties: {
            id: { type: 'string' },
          },
          required: ['id'],
        },
        response: {
          200: {
            type: 'string',
            format: 'binary',
          },
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };

      const entry = store.get(id);
      if (!entry) {
        throw new AppError('ANALYSIS_NOT_FOUND', 'Analysis not found', 404);
      }

      if (!entry.result) {
        throw new AppError('NOT_REANIMATED', 'Analysis has not been reanimated yet', 409);
      }

      const fileName = entry.analysis.fileName.replace(/\.xlsx?$/i, '');

      return reply
        .type('application/zip')
        .header('Content-Disposition', `attachment; filename="${fileName}-reanimated.zip"`)
        .send(Buffer.from(entry.result.zipBytes));
    },
  );
}
