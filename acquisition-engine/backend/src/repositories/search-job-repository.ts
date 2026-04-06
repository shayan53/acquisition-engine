import type { SearchJobRecord } from '../db/schema.js';
import { isDatabaseConfigured, query } from '../db/client.js';
import { readStore, writeStore } from '../services/file-store.js';

type SearchJobInput = Record<string, unknown> & { id: string };

type SearchJobRow = {
  id: string;
  label: string;
  industry: string;
  location: string;
  radius_miles: number | null;
  business_name: string | null;
  lead_count: number;
  frequency: string | null;
  active: boolean;
  last_run_at: string | null;
  next_run_at: string | null;
  payload_json: Record<string, unknown> | null;
};

function mapSearchJob(row: SearchJobRow): SearchJobRecord & Record<string, unknown> {
  return {
    id: row.id,
    label: row.label,
    industry: row.industry,
    location: row.location,
    radiusMiles: row.radius_miles,
    businessName: row.business_name,
    leadCount: row.lead_count,
    frequency: row.frequency,
    active: row.active,
    lastRunAt: row.last_run_at,
    nextRunAt: row.next_run_at,
    ...(row.payload_json || {}),
  };
}

export async function listSearchJobs() {
  if (isDatabaseConfigured()) {
    const result = await query<SearchJobRow>(`
      SELECT id, label, industry, location, radius_miles, business_name, lead_count, frequency, active, last_run_at, next_run_at, payload_json
      FROM search_jobs
      ORDER BY created_at DESC
    `);
    return result.rows.map(mapSearchJob);
  }
  const store = await readStore();
  return store.searchJobs as SearchJobRecord[];
}

export async function createSearchJob(job: SearchJobInput) {
  if (isDatabaseConfigured()) {
    const mapped = {
      label: String(job.label || ''),
      industry: String(job.industry || ''),
      location: String(job.location || ''),
      radiusMiles: job.radiusMiles == null ? null : Number(job.radiusMiles),
      businessName: job.businessName == null ? null : String(job.businessName),
      leadCount: Number(job.leadCount || 10),
      frequency: job.frequency == null ? null : String(job.frequency),
      active: Boolean(job.active ?? true),
      lastRunAt: job.lastRunAt == null ? null : String(job.lastRunAt),
      nextRunAt: job.nextRunAt == null ? null : String(job.nextRunAt),
    };
    await query(
      `INSERT INTO search_jobs (id, label, industry, location, radius_miles, business_name, lead_count, frequency, active, last_run_at, next_run_at, payload_json)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        job.id,
        mapped.label,
        mapped.industry,
        mapped.location,
        mapped.radiusMiles,
        mapped.businessName,
        mapped.leadCount,
        mapped.frequency,
        mapped.active,
        mapped.lastRunAt,
        mapped.nextRunAt,
        JSON.stringify(job),
      ],
    );
    return job;
  }
  const store = await readStore();
  store.searchJobs.unshift(job as unknown as Record<string, unknown>);
  await writeStore(store);
  return job;
}

export async function updateSearchJob(id: string, patch: Partial<SearchJobRecord>) {
  if (isDatabaseConfigured()) {
    const existingRows = await query<SearchJobRow>(
      `SELECT id, label, industry, location, radius_miles, business_name, lead_count, frequency, active, last_run_at, next_run_at, payload_json
       FROM search_jobs
       WHERE id = $1
       LIMIT 1`,
      [id],
    );
    const existing = existingRows.rows[0];
    if (!existing) return null;
    const merged = {
      ...mapSearchJob(existing),
      ...patch,
    };
    await query(
      `UPDATE search_jobs
       SET label = $2,
           industry = $3,
           location = $4,
           radius_miles = $5,
           business_name = $6,
           lead_count = $7,
           frequency = $8,
           active = $9,
           last_run_at = $10,
           next_run_at = $11,
           payload_json = $12,
           updated_at = NOW()
       WHERE id = $1`,
      [
        id,
        merged.label,
        merged.industry,
        merged.location,
        merged.radiusMiles ?? null,
        merged.businessName ?? null,
        merged.leadCount,
        merged.frequency ?? null,
        merged.active,
        merged.lastRunAt ?? null,
        merged.nextRunAt ?? null,
        JSON.stringify(merged),
      ],
    );
    return merged;
  }
  const store = await readStore();
  const nextItems = (store.searchJobs as SearchJobRecord[]).map((item) =>
    item.id === id ? { ...item, ...patch } : item,
  );
  store.searchJobs = nextItems as unknown as Array<Record<string, unknown>>;
  await writeStore(store);
  return nextItems.find((item) => item.id === id) || null;
}
