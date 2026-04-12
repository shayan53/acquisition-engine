import { isDatabaseConfigured, query } from '../db/client.js';
import { readStore, writeStore } from '../services/file-store.js';
function mapRun(row) {
    return {
        id: row.id,
        searchJobId: row.search_job_id,
        status: row.status,
        rawQuery: row.raw_query,
        leadsFound: row.leads_found,
        leadsInserted: row.leads_inserted,
        leadsSkipped: row.leads_skipped,
        error: row.error,
        startedAt: row.started_at,
        completedAt: row.completed_at,
    };
}
export async function listSearchRuns() {
    if (isDatabaseConfigured()) {
        const result = await query(`
      SELECT id, search_job_id, status, raw_query, leads_found, leads_inserted, leads_skipped, error, started_at, completed_at
      FROM search_job_runs
      ORDER BY started_at DESC
      LIMIT 50
    `);
        return result.rows.map(mapRun);
    }
    const store = await readStore();
    return store.searchRuns;
}
export async function createSearchRun(run) {
    if (isDatabaseConfigured()) {
        await query(`INSERT INTO search_job_runs (id, search_job_id, status, raw_query, leads_found, leads_inserted, leads_skipped, error, started_at, completed_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, [
            run.id,
            run.searchJobId,
            run.status,
            JSON.stringify(run.rawQuery || {}),
            run.leadsFound,
            run.leadsInserted,
            run.leadsSkipped,
            run.error,
            run.startedAt,
            run.completedAt,
        ]);
        return run;
    }
    const store = await readStore();
    store.searchRuns.unshift(run);
    await writeStore(store);
    return run;
}
export async function updateSearchRun(id, patch) {
    if (isDatabaseConfigured()) {
        const existing = await query(`SELECT id, search_job_id, status, raw_query, leads_found, leads_inserted, leads_skipped, error, started_at, completed_at
       FROM search_job_runs
       WHERE id = $1
       LIMIT 1`, [id]);
        const row = existing.rows[0];
        if (!row)
            return null;
        const merged = { ...mapRun(row), ...patch };
        await query(`UPDATE search_job_runs
       SET search_job_id = $2,
           status = $3,
           raw_query = $4,
           leads_found = $5,
           leads_inserted = $6,
           leads_skipped = $7,
           error = $8,
           started_at = $9,
           completed_at = $10
       WHERE id = $1`, [
            id,
            merged.searchJobId,
            merged.status,
            JSON.stringify(merged.rawQuery || {}),
            merged.leadsFound,
            merged.leadsInserted,
            merged.leadsSkipped,
            merged.error,
            merged.startedAt,
            merged.completedAt,
        ]);
        return merged;
    }
    const store = await readStore();
    const nextRuns = store.searchRuns.map((run) => String(run.id) === id ? { ...run, ...patch } : run);
    store.searchRuns = nextRuns;
    await writeStore(store);
    return (nextRuns.find((run) => String(run.id) === id) || null);
}
