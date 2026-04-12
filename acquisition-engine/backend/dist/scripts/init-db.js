import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { env } from '../config/env.js';
import { db } from '../db/client.js';
async function main() {
    if (!env.databaseUrl || !db) {
        throw new Error('DATABASE_URL is not configured.');
    }
    const schemaPath = path.resolve(process.cwd(), '../docs/postgres-schema.sql');
    const sql = await readFile(schemaPath, 'utf8');
    await db.query(sql);
    console.log(`Database initialized from ${schemaPath}`);
    await db.end();
}
main().catch((error) => {
    console.error(error);
    process.exit(1);
});
