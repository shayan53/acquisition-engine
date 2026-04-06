import { Queue } from 'bullmq';
import RedisImport from 'ioredis';
import { env } from '../config/env.js';

const Redis = RedisImport as unknown as new (url: string, options?: Record<string, unknown>) => unknown;
const connection = env.redisUrl ? new Redis(env.redisUrl, { maxRetriesPerRequest: null }) : null;

export const queues = {
  searchJobs: connection ? new Queue('search-jobs', { connection }) : null,
  leadEnrichment: connection ? new Queue('lead-enrichment', { connection }) : null,
  leadPrep: connection ? new Queue('lead-prep', { connection }) : null,
  crmSync: connection ? new Queue('crm-sync', { connection }) : null,
};

export async function enqueue(queueName: keyof typeof queues, name: string, data: Record<string, unknown>) {
  const queue = queues[queueName];
  if (!queue) {
    return {
      id: `local-${name}-${Date.now()}`,
      name,
      data,
      local: true,
    };
  }
  return queue.add(name, data);
}
