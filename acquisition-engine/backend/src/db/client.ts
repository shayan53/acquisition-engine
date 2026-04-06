import { Pool, type QueryResultRow } from 'pg';
import { env } from '../config/env.js';

export const db = env.databaseUrl
  ? new Pool({ connectionString: env.databaseUrl })
  : null;

export function isDatabaseConfigured() {
  return !!db;
}

export async function query<T extends QueryResultRow = QueryResultRow>(text: string, params: unknown[] = []) {
  if (!db) {
    throw new Error('DATABASE_URL is not configured.');
  }
  const result = await db.query<T>(text, params);
  return result;
}
