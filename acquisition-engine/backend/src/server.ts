import { buildApp } from './app.js';
import { env } from './config/env.js';

const app = buildApp();

app.listen({ port: env.port, host: '0.0.0.0' })
  .then(() => {
    app.log.info(`Acquisition backend listening on ${env.port}`);
  })
  .catch((error) => {
    app.log.error(error);
    process.exit(1);
  });
