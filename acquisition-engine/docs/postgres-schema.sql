CREATE TABLE search_jobs (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  industry TEXT NOT NULL,
  location TEXT NOT NULL,
  radius_miles INTEGER,
  business_name TEXT,
  lead_count INTEGER NOT NULL DEFAULT 10,
  frequency TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  last_run_at TIMESTAMPTZ,
  next_run_at TIMESTAMPTZ,
  payload_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE search_job_runs (
  id TEXT PRIMARY KEY,
  search_job_id TEXT REFERENCES search_jobs(id) ON DELETE SET NULL,
  status TEXT NOT NULL,
  raw_query JSONB,
  leads_found INTEGER NOT NULL DEFAULT 0,
  leads_inserted INTEGER NOT NULL DEFAULT 0,
  leads_skipped INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE TABLE leads (
  id TEXT PRIMARY KEY,
  search_job_id TEXT REFERENCES search_jobs(id) ON DELETE SET NULL,
  source TEXT NOT NULL DEFAULT 'search',
  source_external_id TEXT,
  company TEXT NOT NULL,
  owner_name TEXT,
  owner_title TEXT,
  industry TEXT NOT NULL,
  website TEXT,
  phone TEXT,
  owner_email TEXT,
  address TEXT,
  city TEXT,
  state TEXT,
  rating NUMERIC(3,2),
  reviews INTEGER NOT NULL DEFAULT 0,
  revenue_band TEXT,
  google_maps_url TEXT,
  linkedin_search_url TEXT,
  apollo_search_url TEXT,
  instagram_url TEXT,
  facebook_url TEXT,
  linkedin_url TEXT,
  tiktok_url TEXT,
  enrichment_status TEXT NOT NULL DEFAULT 'pending',
  prep_status TEXT NOT NULL DEFAULT 'queued',
  crm_status TEXT NOT NULL DEFAULT 'not-sent',
  stage TEXT NOT NULL DEFAULT 'New',
  notes TEXT,
  dedupe_key TEXT NOT NULL,
  last_contacted_at TIMESTAMPTZ,
  payload_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX leads_dedupe_key_idx ON leads(dedupe_key);
CREATE INDEX leads_stage_idx ON leads(stage);
CREATE INDEX leads_crm_status_idx ON leads(crm_status);
CREATE INDEX leads_search_job_idx ON leads(search_job_id);

CREATE TABLE lead_prep (
  id TEXT PRIMARY KEY,
  lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  prep_summary TEXT,
  outreach_angle TEXT,
  cold_call_script TEXT,
  cold_email_subject TEXT,
  cold_email_body TEXT,
  pitch TEXT,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX lead_prep_lead_id_idx ON lead_prep(lead_id);

CREATE TABLE lead_activity (
  id TEXT PRIMARY KEY,
  lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  message TEXT NOT NULL,
  metadata_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX lead_activity_lead_id_idx ON lead_activity(lead_id, created_at DESC);

CREATE TABLE crm_sync_events (
  id TEXT PRIMARY KEY,
  lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  crm_contact_id TEXT,
  crm_opportunity_id TEXT,
  payload_json JSONB,
  response_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX crm_sync_events_lead_id_idx ON crm_sync_events(lead_id, created_at DESC);
