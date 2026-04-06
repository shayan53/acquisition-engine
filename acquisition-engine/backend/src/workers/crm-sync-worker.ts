import { syncLeadToCrm } from '../services/crm-sync.js';
import { logger } from '../lib/logger.js';

export async function runCrmSyncWorker(payload: { leadId: string; createOpportunity?: boolean }) {
  logger.info('crm-sync-worker:start', payload);
  const result = await syncLeadToCrm(payload);
  logger.info('crm-sync-worker:complete', result);
  return result;
}
