import { discoverBusinesses } from '../services/search-discovery.js';
import { logger } from '../lib/logger.js';
export async function runSearchWorker(payload) {
    logger.info('search-worker:start', payload);
    const results = await discoverBusinesses(payload);
    logger.info('search-worker:complete', { count: results.length });
    return results;
}
