/**
 * Health check routes
 */
import type { FastifyPluginAsync } from 'fastify';

export const healthRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/health/live', {
    schema: {
      description: 'Liveness check',
      response: {
        200: {
          type: 'object',
          properties: {
            status: { type: 'string' },
          },
        },
      },
    },
    handler: async () => {
      return { status: 'ok' };
    },
  });

  fastify.get('/health/ready', {
    schema: {
      description: 'Readiness check',
      response: {
        200: {
          type: 'object',
          properties: {
            status: { type: 'string' },
          },
        },
      },
    },
    handler: async () => {
      // Config is validated at startup, so if we're here, we're ready
      return { status: 'ok' };
    },
  });
};
