import type { LeadRecord } from '../db/schema.js';
import { isDatabaseConfigured, query } from '../db/client.js';
import { readStore, writeStore } from '../services/file-store.js';

type LeadRow = {
  id: string;
  company: string;
  owner_name: string | null;
  owner_title: string | null;
  industry: string;
  website: string | null;
  phone: string | null;
  owner_email: string | null;
  address: string | null;
  revenue_band: string | null;
  enrichment_status: string;
  prep_status: string;
  crm_status: string;
  stage: string;
  notes: string | null;
  payload_json: Record<string, unknown> | null;
};

function mapLead(row: LeadRow): LeadRecord & Record<string, unknown> {
  return {
    id: row.id,
    company: row.company,
    ownerName: row.owner_name,
    ownerTitle: row.owner_title,
    industry: row.industry,
    website: row.website,
    phone: row.phone,
    ownerEmail: row.owner_email,
    address: row.address,
    revenueBand: row.revenue_band,
    enrichmentStatus: row.enrichment_status,
    prepStatus: row.prep_status,
    crmStatus: row.crm_status,
    stage: row.stage,
    notes: row.notes,
    ...(row.payload_json || {}),
  };
}

export async function listLeads() {
  if (isDatabaseConfigured()) {
    const result = await query<LeadRow>(`
      SELECT id, company, owner_name, owner_title, industry, website, phone, owner_email, address, revenue_band,
             enrichment_status, prep_status, crm_status, stage, notes, payload_json
      FROM leads
      ORDER BY created_at DESC
    `);
    return result.rows.map(mapLead);
  }
  const store = await readStore();
  return store.leads as LeadRecord[];
}

export async function getLead(id: string) {
  if (isDatabaseConfigured()) {
    const result = await query<LeadRow>(
      `SELECT id, company, owner_name, owner_title, industry, website, phone, owner_email, address, revenue_band,
              enrichment_status, prep_status, crm_status, stage, notes, payload_json
       FROM leads
       WHERE id = $1
       LIMIT 1`,
      [id],
    );
    return result.rows[0] ? mapLead(result.rows[0]) : null;
  }
  const store = await readStore();
  return ((store.leads as LeadRecord[]).find((lead) => lead.id === id) || null) as (LeadRecord & Record<string, unknown>) | null;
}

export async function bulkUpsertLeads(items: Array<Record<string, unknown>>) {
  if (isDatabaseConfigured()) {
    for (const item of items) {
      const id = String(item.id);
      if (!id) continue;
      await query(
        `INSERT INTO leads (
           id, search_job_id, source, source_external_id, company, owner_name, owner_title, industry, website, phone,
           owner_email, address, city, state, rating, reviews, revenue_band, google_maps_url, linkedin_search_url,
           apollo_search_url, instagram_url, facebook_url, linkedin_url, tiktok_url, enrichment_status, prep_status,
           crm_status, stage, notes, dedupe_key, last_contacted_at, payload_json
         ) VALUES (
           $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,
           $11,$12,$13,$14,$15,$16,$17,$18,$19,
           $20,$21,$22,$23,$24,$25,$26,
           $27,$28,$29,$30,$31,$32
         )
         ON CONFLICT (id) DO UPDATE SET
           search_job_id = EXCLUDED.search_job_id,
           source = EXCLUDED.source,
           source_external_id = EXCLUDED.source_external_id,
           company = EXCLUDED.company,
           owner_name = EXCLUDED.owner_name,
           owner_title = EXCLUDED.owner_title,
           industry = EXCLUDED.industry,
           website = EXCLUDED.website,
           phone = EXCLUDED.phone,
           owner_email = EXCLUDED.owner_email,
           address = EXCLUDED.address,
           city = EXCLUDED.city,
           state = EXCLUDED.state,
           rating = EXCLUDED.rating,
           reviews = EXCLUDED.reviews,
           revenue_band = EXCLUDED.revenue_band,
           google_maps_url = EXCLUDED.google_maps_url,
           linkedin_search_url = EXCLUDED.linkedin_search_url,
           apollo_search_url = EXCLUDED.apollo_search_url,
           instagram_url = EXCLUDED.instagram_url,
           facebook_url = EXCLUDED.facebook_url,
           linkedin_url = EXCLUDED.linkedin_url,
           tiktok_url = EXCLUDED.tiktok_url,
           enrichment_status = EXCLUDED.enrichment_status,
           prep_status = EXCLUDED.prep_status,
           crm_status = EXCLUDED.crm_status,
           stage = EXCLUDED.stage,
           notes = EXCLUDED.notes,
           dedupe_key = EXCLUDED.dedupe_key,
           last_contacted_at = EXCLUDED.last_contacted_at,
           payload_json = EXCLUDED.payload_json,
           updated_at = NOW()`,
        [
          id,
          item.searchId ?? null,
          item.source ?? 'search',
          item.sourceExternalId ?? null,
          String(item.company || ''),
          item.ownerName ?? null,
          item.ownerTitle ?? null,
          String(item.industry || ''),
          item.website ?? null,
          item.phone ?? null,
          item.ownerEmail ?? null,
          item.address ?? null,
          item.city ?? null,
          item.state ?? null,
          item.rating ?? null,
          item.reviews ?? 0,
          item.revenue ?? item.revenueBand ?? null,
          item.googleMapsUrl ?? null,
          item.linkedinSearch ?? null,
          item.apolloSearch ?? null,
          item.instagramUrl ?? null,
          item.facebookUrl ?? null,
          item.linkedinUrl ?? null,
          item.tiktokUrl ?? null,
          item.enrichmentStatus ?? 'pending',
          item.prepStatus ?? 'queued',
          item.crmStatus ?? 'not-sent',
          item.stage ?? 'New',
          item.notes ?? null,
          item.dedupeKey ?? `${String(item.company || '').toLowerCase()}::${String(item.address || '').toLowerCase()}`,
          item.lastContactedAt ?? null,
          JSON.stringify(item),
        ],
      );
    }
    return listLeads();
  }
  const store = await readStore();
  const byId = new Map((store.leads as Array<Record<string, unknown>>).map((lead) => [String(lead.id), lead]));

  for (const item of items) {
    const id = String(item.id);
    if (!id) continue;
    const existing = byId.get(id);
    byId.set(id, {
      ...existing,
      ...item,
      id,
    });
  }

  const nextLeads = Array.from(byId.values()).sort((a, b) =>
    String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')),
  );
  store.leads = nextLeads;
  await writeStore(store);
  return nextLeads;
}

export async function updateLead(id: string, patch: Record<string, unknown>) {
  if (isDatabaseConfigured()) {
    const existing = await getLead(id);
    if (!existing) return null;
    const merged = {
      ...existing,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    await bulkUpsertLeads([merged]);
    return merged;
  }
  const store = await readStore();
  const nextLeads = (store.leads as Array<Record<string, unknown>>).map((lead) =>
    String(lead.id) === id ? { ...lead, ...patch, updatedAt: new Date().toISOString() } : lead,
  );
  store.leads = nextLeads;
  await writeStore(store);
  return nextLeads.find((lead) => String(lead.id) === id) || null;
}
