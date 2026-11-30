/**
 * Request ID plugin
 * Adds X-Request-Id header to every response
 */
import type { FastifyPluginAsync } from 'fastify';
import fp from 'fastify-plugin';

const requestIdPlugin: FastifyPluginAsync = async (fastify) => {
  fastify.addHook('onSend', async (request, reply) => {
    reply.header('X-Request-Id', request.id);
  });
};

export const requestId = fp(requestIdPlugin, {
  name: 'request-id',
});
