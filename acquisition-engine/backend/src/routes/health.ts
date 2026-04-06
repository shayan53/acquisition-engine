import type { FastifyInstance } from 'fastify';
import { env } from '../config/env.js';
import { getCrmSyncDiagnostics } from '../services/crm-sync.js';

export async function healthRoutes(app: FastifyInstance) {
  app.get('/api/health', async () => {
    const crm = await getCrmSyncDiagnostics();
    return {
      ok: true,
      services: {
        db: env.databaseUrl ? 'configured' : 'missing',
        redis: env.redisUrl ? 'configured' : 'missing',
        anthropic: env.anthropicApiKey ? 'configured' : 'missing',
        crm: crm.configured ? 'configured' : 'missing',
      },
      diagnostics: {
        crm,
      },
    };
  });
}
