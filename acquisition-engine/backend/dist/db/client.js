import { Pool } from 'pg';
import { env } from '../config/env.js';
export const db = env.databaseUrl
    ? new Pool({ connectionString: env.databaseUrl })
    : null;
export function isDatabaseConfigured() {
    return !!db;
}
export async function query(text, params = []) {
    if (!db) {
        throw new Error('DATABASE_URL is not configured.');
    }
    const result = await db.query(text, params);
    return result;
}
