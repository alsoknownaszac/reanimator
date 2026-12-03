/**
 * Application bootstrap
 * Exports configureApp() used by main.ts and all tests
 */
import Fastify from 'fastify';
import helmet from '@fastify/helmet';
import cors from '@fastify/cors';
import swagger from '@fastify/swagger';
import swaggerUI from '@fastify/swagger-ui';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { readFileSync } from 'fs';
import { type Env } from './config/env.js';
import { createWorkerPool, type WorkerPoolService } from './services/worker-pool.js';
import { errorHandler } from './http/plugins/error-handler.js';
import { requestId } from './http/plugins/request-id.js';
import { validateRequestBody } from './http/middleware/validate-request-body.js';
import { healthRoutes } from './http/routes/health.js';
import { analysesRoutes } from './http/routes/analyses.js';
import { reanimateRoutes } from './http/routes/reanimate.js';
import { downloadRoutes } from './http/routes/download.js';
import { computeRoutes } from './http/routes/compute.js';
import { siteChromeCss, siteChromeJs } from './http/docs-theme.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const require = createRequire(import.meta.url);
// Zip library for the in-browser code preview, served same-origin so the CSP allows it
const jszipDir = dirname(require.resolve('jszip/dist/jszip.min.js'));
// Self-hosted fonts (no third-party font CDN)
const fontDirs = [
  dirname(require.resolve('@fontsource/inter/files/inter-latin-400-normal.woff2')),
  dirname(require.resolve('@fontsource/space-grotesk/files/space-grotesk-latin-600-normal.woff2')),
];
const FONT_FILES = new Set([
  '/inter-latin-400-normal.woff2',
  '/inter-latin-500-normal.woff2',
  '/inter-latin-600-normal.woff2',
  '/space-grotesk-latin-500-normal.woff2',
  '/space-grotesk-latin-600-normal.woff2',
]);
const webRoot = join(__dirname, '../web');

export async function configureApp(env: Env, workerPool?: WorkerPoolService) {
  // Create worker pool if not provided (tests can inject a mock)
  const pool = workerPool || createWorkerPool(env);
  // Check if pino-pretty is available (dev mode)
  let prettyTransport;
  try {
    if (env.NODE_ENV === 'development') {
      await import('pino-pretty');
      prettyTransport = {
        target: 'pino-pretty',
        options: { colorize: true },
      };
    }
  } catch {
    // pino-pretty not available (production), use plain pino
  }

  const fastify = Fastify({
    logger: prettyTransport
      ? {
          level: env.LOG_LEVEL,
          transport: prettyTransport,
        }
      : {
          level: env.LOG_LEVEL,
        },
    bodyLimit: (env.MAX_UPLOAD_MB + 1) * 1024 * 1024, // the upload limit plus multipart overhead
    genReqId: () => crypto.randomUUID(),
    trustProxy: env.TRUST_PROXY_HOPS > 0,
  });

  // Plugins (order matters)
  fastify.register(requestId);
  fastify.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        // Inline style attributes are set by the app's DOM code; scripts stay file-only
        styleSrc: ["'self'", "'unsafe-inline'"],
        fontSrc: ["'self'"],
        scriptSrc: ["'self'"],
        imgSrc: ["'self'", 'data:'],
        // Production is served over HTTPS; locally (http://localhost) WebKit would
        // otherwise upgrade every asset request to https and fail
        upgradeInsecureRequests: env.NODE_ENV === 'production' ? [] : null,
      },
    },
  });
  fastify.register(cors, {
    origin: env.CORS_ORIGINS,
  });

  // Rate limiting
  await fastify.register(rateLimit, {
    global: false,
    errorResponseBuilder: (request, context) => {
      return {
        error: {
          code: 'RATE_LIMITED',
          message: `Rate limit exceeded, retry in ${context.after}`,
          requestId: request.id,
        },
      };
    },
  });

  // Multipart for file uploads
  fastify.register(multipart, {
    limits: {
      fileSize: env.MAX_UPLOAD_MB * 1024 * 1024,
      files: 1,
    },
  });

  // Swagger
  fastify.register(swagger, {
    openapi: {
      info: {
        title: 'Reanimator API',
        version: '0.1.0',
        description:
          'Turn the spreadsheet your business runs on into working software, and see that the numbers still match.',
      },
      // Relative, so "Try it out" calls the server the page was loaded from
      servers: [{ url: '/' }],
    },
  });
  fastify.register(swaggerUI, {
    routePrefix: '/docs',
    theme: {
      title: 'API reference · Reanimator',
      css: [{ filename: 'site-chrome.css', content: siteChromeCss }],
      js: [{ filename: 'site-chrome.js', content: siteChromeJs }],
    },
  });

  // Static files (web/)
  fastify.register(fastifyStatic, {
    root: webRoot,
    prefix: '/',
    extensions: ['html'],
    index: ['index.html'],
  });

  fastify.register(fastifyStatic, {
    root: jszipDir,
    prefix: '/vendor/',
    decorateReply: false,
    allowedPath: (pathName) => pathName === '/jszip.min.js',
  });

  fastify.register(fastifyStatic, {
    root: fontDirs,
    prefix: '/fonts/',
    decorateReply: false,
    allowedPath: (pathName) => FONT_FILES.has(pathName),
    maxAge: '30d',
    immutable: true,
  });

  // Site config for the static pages (waitlist link only when configured)
  const siteConfig = `window.REANIMATOR_CONFIG = ${JSON.stringify({
    waitlistUrl: env.WAITLIST_URL ?? null,
    // What this server can handle; the upload screen shows these and checks file size
    limits: {
      maxUploadMb: env.MAX_UPLOAD_MB,
      maxFormulaCells: env.MAX_FORMULA_CELLS,
      maxFilledCells: env.MAX_FILLED_CELLS,
      maxSheets: env.MAX_SHEETS,
    },
  })};\n`;
  fastify.get('/site-config.js', { schema: { hide: true } }, async (_request, reply) => {
    return reply.type('application/javascript; charset=utf-8').send(siteConfig);
  });

  // Static files (demo/ samples)
  fastify.register(fastifyStatic, {
    root: join(__dirname, '../demo'),
    prefix: '/samples/',
    decorateReply: false,
  });

  // Error handling
  fastify.setErrorHandler(errorHandler);

  // Unknown routes: a real page for people, the error envelope for API clients
  const notFoundPage = readFileSync(join(webRoot, '404.html'), 'utf-8');
  fastify.setNotFoundHandler((request, reply) => {
    const wantsHtml =
      request.method === 'GET' &&
      !request.url.startsWith('/v1/') &&
      (request.headers.accept ?? '').includes('text/html');
    if (wantsHtml) {
      return reply.code(404).type('text/html; charset=utf-8').send(notFoundPage);
    }
    return reply.code(404).send({
      error: {
        code: 'NOT_FOUND',
        message: `No route for ${request.method} ${request.url.split('?')[0]}`,
        details: {},
        requestId: request.id,
      },
    });
  });

  // Global request body validation (prototype pollution defense)
  fastify.addHook('preHandler', validateRequestBody);

  // Routes
  fastify.register(healthRoutes);
  fastify.register(analysesRoutes, { prefix: '/v1', env, workerPool: pool });
  fastify.register(reanimateRoutes, { prefix: '/v1', env, workerPool: pool });
  fastify.register(downloadRoutes, { prefix: '/v1' });
  fastify.register(computeRoutes, { prefix: '/v1', env });

  // Cleanup on close
  fastify.addHook('onClose', async () => {
    await pool.destroy();
  });

  return fastify;
}
