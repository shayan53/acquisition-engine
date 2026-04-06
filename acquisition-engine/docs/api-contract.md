# Acquisition Engine API Contract

## Auth

For MVP:

- admin session cookie if hosted beside internal tools
or
- bearer token for internal use

## Health

### `GET /api/health`

Response:

```json
{
  "ok": true,
  "services": {
    "db": "ok",
    "redis": "ok"
  }
}
```

## Saved Searches

### `GET /api/search-jobs`

Returns all saved searches.

### `POST /api/search-jobs`

Request:

```json
{
  "label": "Miami HVAC",
  "industry": "HVAC contractors",
  "location": "Miami, FL",
  "radiusMiles": 20,
  "businessName": "",
  "leadCount": 25,
  "frequency": "daily",
  "active": true
}
```

### `POST /api/search-jobs/:id/run`

Queues an immediate run.

Response:

```json
{
  "queued": true,
  "runId": "run_123"
}
```

### `POST /api/search-jobs/run-once`

For ad hoc manual searches.

Request:

```json
{
  "industry": "Dental",
  "location": "Austin, TX",
  "radiusMiles": 15,
  "businessName": "",
  "leadCount": 10
}
```

Response:

```json
{
  "queued": true,
  "runId": "run_456"
}
```

## Leads

### `GET /api/leads`

Query params:

- `stage`
- `crmStatus`
- `searchJobId`
- `prepStatus`
- `enrichmentStatus`
- `limit`
- `cursor`

### `GET /api/leads/:id`

Returns one lead plus prep and activity.

### `PATCH /api/leads/:id`

Update mutable lead fields.

Request:

```json
{
  "stage": "Contacted",
  "notes": "Owner asked for a follow-up next week."
}
```

### `POST /api/leads/:id/enrich`

Queues enrichment for one lead.

### `POST /api/leads/:id/generate-prep`

Queues prep generation for one lead.

### `POST /api/leads/:id/sync-crm`

Request:

```json
{
  "createOpportunity": true
}
```

Response:

```json
{
  "ok": true,
  "crmContactId": "contact_123",
  "crmOpportunityId": "opp_123"
}
```

## Search Runs

### `GET /api/search-runs`

List recent runs and statuses.

### `GET /api/search-runs/:id`

Return run details:

- query
- status
- inserted count
- skipped count
- errors

## Internal Worker Endpoints

These can be internal-only if preferred.

### `POST /internal/jobs/search`
### `POST /internal/jobs/enrich`
### `POST /internal/jobs/prep`
### `POST /internal/jobs/sync-crm`

