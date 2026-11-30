/**
 * Application bootstrap
 * Exports configureApp() used by main.ts and all tests
 */
import Fastify from 'fastify';
import helmet from '@fastify/helmet';
import cors from '@fastify/cors';
import swagger from '@fastify/swagger';
import swaggerUI from '@fastify/swagger-ui';
import { type Env } from './config/env.js';
import { errorHandler } from './http/plugins/error-handler.js';
import { requestId } from './http/plugins/request-id.js';
import { healthRoutes } from './http/routes/health.js';

export function configureApp(env: Env) {
  const fastify = Fastify({
    logger:
      env.NODE_ENV === 'development'
        ? {
            level: env.LOG_LEVEL,
            transport: {
              target: 'pino-pretty',
              options: { colorize: true },
            },
          }
        : {
            level: env.LOG_LEVEL,
          },
    bodyLimit: 10 * 1024 * 1024, // 10 MB
    genReqId: () => crypto.randomUUID(),
  });

  // Plugins (order matters)
  fastify.register(requestId);
  fastify.register(helmet);
  fastify.register(cors, {
    origin: env.CORS_ORIGINS,
  });

  // Swagger
  fastify.register(swagger, {
    openapi: {
      info: {
        title: 'Reanimator API',
        version: '0.1.0',
        description:
          'Turn your spreadsheet into owned, documented API code, with proof it matches Excel.',
      },
      servers: [{ url: 'http://localhost:3000' }],
    },
  });
  fastify.register(swaggerUI, {
    routePrefix: '/docs',
  });

  // Error handling
  fastify.setErrorHandler(errorHandler);

  // Routes
  fastify.register(healthRoutes);

  return fastify;
}
