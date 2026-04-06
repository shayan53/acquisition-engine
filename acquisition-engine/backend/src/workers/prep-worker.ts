import { generateLeadPrep } from '../services/anthropic.js';
import { logger } from '../lib/logger.js';

export async function runPrepWorker(payload: { leadId: string; prompt: string }) {
  logger.info('prep-worker:start', { leadId: payload.leadId });
  const text = await generateLeadPrep(payload.prompt);
  logger.info('prep-worker:complete', { leadId: payload.leadId });
  return text;
}
