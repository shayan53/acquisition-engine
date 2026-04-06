# Worker Blueprint

## Queue Names

- `search-jobs`
- `lead-enrichment`
- `lead-prep`
- `crm-sync`

## 1. Search Worker

### Input

```json
{
  "searchJobId": "job_123",
  "industry": "HVAC contractors",
  "location": "Miami, FL",
  "radiusMiles": 20,
  "businessName": "",
  "leadCount": 25
}
```

### Responsibilities

- run business discovery query
- normalize returned records
- compute `dedupe_key`
- insert new leads
- update run stats
- queue enrichment for new leads

### Deterministic logic

- dedupe
- required field validation
- run statistics
- job status transitions

## 2. Enrichment Worker

### Input

```json
{
  "leadId": "lead_123"
}
```

### Responsibilities

- enrich website
- enrich socials
- enrich contact confidence
- update lead fields
- mark `enrichment_status`
- queue prep generation

### Deterministic logic

- field updates
- confidence scoring
- fallback ordering

## 3. Prep Worker

### Input

```json
{
  "leadId": "lead_123"
}
```

### Responsibilities

- read lead context
- generate:
  - prep summary
  - outreach angle
  - cold call script
  - cold email subject/body
  - pitch
- upsert into `lead_prep`
- mark lead `prep_status = ready`

### AI responsibilities

- only the generated content

### Deterministic responsibilities

- prompt assembly
- output persistence
- activity log creation

## 4. CRM Sync Worker

### Input

```json
{
  "leadId": "lead_123",
  "createOpportunity": true
}
```

### Responsibilities

- read lead + prep
- create/update CRM contact
- optionally create opportunity
- write sync event
- mark lead `crm_status = synced`

## Scheduling

### Cron / scheduler

Run every 15 minutes:

- find active `search_jobs`
- if `next_run_at <= now()`
- enqueue search worker
- compute next run

## Retry Strategy

- search worker: 2 retries
- enrichment worker: 3 retries
- prep worker: 2 retries
- CRM sync worker: 3 retries

Backoff:

- exponential
- max delay 15 minutes

