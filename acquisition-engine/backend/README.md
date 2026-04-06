# Acquisition Engine Backend

## Purpose

This backend is the first real automation layer for the acquisition app.

Right now it provides:

- a Fastify API scaffold
- file-backed storage for saved searches and leads
- queue scaffolding for future workers
- provider-driven discovery with fallback logic
- a clean place to add Postgres, Redis, Anthropic, and CRM sync

## Local Development

### 1. Install dependencies

```bash
npm install
```

### 2. Copy env example

```bash
cp .env.example .env
```

### 3. Run the backend

```bash
npm run dev
```

Default port:

- `4100`

### 4. Run the frontend

From the acquisition app root:

```bash
npm run dev
```

The Vite dev server proxies `/api` requests to `http://localhost:4100`.

## Current Storage Mode

The backend now supports two storage modes:

1. `Postgres mode`
   - used automatically when `DATABASE_URL` is configured
2. `File fallback mode`
   - uses `backend/data/store.json`
   - used when `DATABASE_URL` is missing

This lets you keep moving locally without blocking on infrastructure.

## Current Endpoints

- `GET /api/health`
- `GET /api/search-jobs`
- `POST /api/search-jobs`
- `POST /api/search-jobs/run-once`
- `POST /api/search-jobs/:id/run`
- `GET /api/search-runs`
- `GET /api/leads`
- `GET /api/leads/:id`
- `PATCH /api/leads/:id`
- `POST /api/leads/bulk-upsert`
- `POST /api/leads/:id/enrich`
- `POST /api/leads/:id/generate-prep`
- `POST /api/leads/:id/sync-crm`

## Discovery Providers

The backend now resolves discovery in this order:

1. `SEARCH_PROVIDER=google_places` when `GOOGLE_PLACES_API_KEY` is configured
2. `SEARCH_PROVIDER=serpapi` when `SERPAPI_KEY` is configured
3. `SEARCH_PROVIDER=anthropic` or Anthropic fallback when no provider key is configured

If `SEARCH_PROVIDER` is blank, the backend will automatically prefer:

1. Google Places
2. SerpApi
3. Anthropic fallback

Notes:

- `google_places` and `serpapi` give you real source-backed business discovery
- those providers do not reliably return owner names, so the current adapter uses `Owner / Operator` placeholders until deeper enrichment is added
- `anthropic` is still useful as a fallback, but it should no longer be treated as the long-term discovery source

## What Is Still Stubbed

- provider-specific detail enrichment beyond basic search result mapping
- deeper contact/owner discovery after the initial lead is found
- real CRM sync calls
- Redis-backed workers
- normalized Postgres persistence beyond payload mirroring

## Database Bootstrap

When `DATABASE_URL` is configured:

```bash
npm run db:init
```

This initializes Postgres from:

- `../docs/postgres-schema.sql`

## Suggested Next Step

1. add provider-specific detail enrichment after discovery
2. replace `Owner / Operator` placeholders with true decision-maker discovery
3. implement real `sync-crm`
4. move more of the lead lifecycle into normalized Postgres tables
