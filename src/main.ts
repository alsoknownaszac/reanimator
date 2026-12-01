/**
 * Application entry point
 */
import { configureApp } from './app.js';
import { loadEnv } from './config/env.js';

const env = loadEnv();
const app = await configureApp(env);

try {
  await app.listen({ port: env.PORT, host: env.HOST });
  app.log.info(`Reanimator API listening on http://${env.HOST}:${env.PORT}`);
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
