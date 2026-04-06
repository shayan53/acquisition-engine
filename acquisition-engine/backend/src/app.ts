import Fastify from 'fastify';
import { healthRoutes } from './routes/health.js';
import { searchJobRoutes } from './routes/search-jobs.js';
import { leadRoutes } from './routes/leads.js';

export function buildApp() {
  const app = Fastify({
    logger: true,
  });

  app.register(healthRoutes);
  app.register(searchJobRoutes);
  app.register(leadRoutes);

  return app;
}
